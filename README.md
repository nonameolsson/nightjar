<h1 align="center">
  <img src="docs/design/banner.webp" alt="Nightjar: the software factory that works while you are sleeping">
</h1>

Nightjar builds a repo's Features with nobody at the keyboard. It reads a Feature's Tickets from a Tracker, has a Coding agent (Claude Code) build each one on a single branch, and opens one draft pull request per Feature on a Code host.

Today the Tracker is GitHub Issues or Azure DevOps Boards, and the Code host is GitHub or Azure Repos, chosen apart. The words used here (Feature, Ticket, Signal, Go, …) are defined in [GLOSSARY.md](GLOSSARY.md).

**New here?** Start with [the guide](docs/guide/README.md): short pages from install to your first draft pull request, writing Features, configuring and Workflows. This README is the full reference.

## Get started

You need Node 24, git, `gh` or `az` signed in, and `claude` signed in; `init` checks the rest. In the repo you want built:

```bash
npm i -g @nonameolsson/nightjar
nightjar init
```

`init` checks your machine, guesses the setup from `origin` and asks you to confirm it once, makes a first Feature with one Ticket from a sentence you type, waits while you assign it to yourself and give it the Go on the Tracker, builds it while you watch, and ends at the draft pull request with a recap of how to go on.

In Claude Code, install the plugin and let it walk you through the same path: `/plugin marketplace add nonameolsson/nightjar`, then `/plugin install nightjar@nightjar`, then `/nightjar:setup`.

The rest of this README is the reference.

## Platforms and requirements

- macOS, Linux, or WSL2 on Windows. On native Windows every command stops with a message saying so. WSL1 is not supported: Claude Code cannot sandbox there, so Nightjar refuses to build.
- On Linux and WSL2: `bubblewrap` and `socat`, which Claude Code's sandbox needs (`sudo apt-get install bubblewrap socat`, or `sudo dnf install bubblewrap socat` on Fedora). Without them Nightjar refuses to build, and `nightjar doctor` fails its `sandbox` line. macOS needs nothing extra.
- Node 24 or later.
- `git`, in a checkout whose `origin` is the Code host's repo, which `git fetch` can read with your own git login.
- With GitHub as the Tracker or the Code host: [`gh`](https://cli.github.com/), signed in (`gh auth login`).
- With Azure DevOps Boards as the Tracker or Azure Repos as the Code host: the [Azure CLI](https://learn.microsoft.com/cli/azure/) signed in (`az login`), else a personal access token in `AZURE_DEVOPS_EXT_PAT`. Nightjar asks `az` first, and signs in once for both. The token needs Work Items (Read & write) for either; for the Tracker, unless `factory.json` sets `trusted`, Identity (Read); for Azure Repos, Code (Read & write). Nightjar pushes to Azure Repos with this sign-in as a header for `dev.azure.com` alone; it never writes it into a remote or a git config.
- [`claude`](https://claude.com/claude-code) (Claude Code), signed in. Nightjar bills your Claude plan. If `ANTHROPIC_API_KEY` is set it refuses to start, unless you pass `--use-api-key`.
- If your git setup signs commits, the signing key must be unlocked: Nightjar stops when git cannot sign.

## Install

Nightjar needs Node, but the repo it builds need not be a Node project. It is a tool you run on a machine, like `gh` or `claude`: it works in worktrees outside your checkout and uses that machine's logins. Only `factory.json` belongs to the repo.

| You are…                                                              | Install                         |
| --------------------------------------------------------------------- | ------------------------------- |
| Running it yourself, on any repo (the usual case)                     | Globally, once for your user    |
| Trying it, or running it now and then                                 | Not at all: use `npx`           |
| In a Node repo where everyone, or CI, must run the same version       | Pin it as a dev dependency      |

**Globally** keeps `package.json` and `node_modules` out of the repo, so it works the same for a Python, Go or Node project:

```bash
npm i -g @nonameolsson/nightjar
nightjar init
```

**With `npx`**, nothing is installed; each command fetches the package:

```bash
npx @nonameolsson/nightjar init
```

The commands below are written as `nightjar …`; with `npx`, put `npx @nonameolsson/nightjar` in its place.

**As a dev dependency**, the version is locked with the repo, so a team and CI all run the same one. Use it in a repo that is a Node project already, and run it as `npx nightjar …`:

```bash
npm i -D @nonameolsson/nightjar
```

Whichever you pick, commit `factory.json`, with `.factory/` in `.gitignore` (`init` adds it when run on a terminal).

From a tarball, built from a clone of this repo:

```bash
npm ci
npm pack
```

`npm pack` builds `dist/` first and writes `nonameolsson-nightjar-<version>.tgz`. Install that file the same way:

```bash
npm i -g /path/to/nonameolsson-nightjar-0.0.0.tgz
```

## Set up: `nightjar init`

In the repo you want built, run:

```bash
nightjar init
```

Before it asks or writes anything, `init` checks this machine with `doctor`'s own checks: the platform, the sandbox, Node, `ANTHROPIC_API_KEY` without `--use-api-key`, a git checkout with an `origin`, `claude` installed and signed in, and the logins of the Tracker and Code host that your flags and `origin` name (with answers piped in, a GitHub `origin` only). It lists every check that fails with how to fix it, writes nothing and exits 2. When your answers choose the Tracker and Code host, it checks their logins too, before it writes.

**On a terminal**, in a repo with no `factory.json` and an `origin` on GitHub or Azure DevOps, `init` runs the tour: the setup, a first Feature, its build and a recap. It does not run with `--yes`, with `--no-tour`, with answers piped in, or when `factory.json` is already there; those behave as described below. It starts by guessing the setup: the Tracker and Code host on the repo `origin` names (GitHub Issues and GitHub, or Azure DevOps Boards and Azure Repos), the check command the repo names, and the commands the Coding agent may run. It asks for the check command only when the repo names none or several. It also proposes a `setup` command, the install the repo's lockfile names (`npm ci`, `pnpm install --frozen-lockfile`, `yarn install --frozen-lockfile`, `bun install --frozen-lockfile`); `--setup CMD` sets it, and `--setup none` writes none. After it writes `factory.json`, `init` runs the setup once on the checkout, shows its output, then runs the check; a failed setup skips the check. In a repo with a Prettier config, `init` also runs the repo's installed Prettier on the `factory.json` it writes (never one fetched with `npx`); without it installed, it says to run `prettier --write factory.json`. When the check fails on this checkout, `init` prints the last 30 lines of its output.

An **Azure DevOps `origin`** is any of `https://dev.azure.com/<org>/<project>/_git/<repo>`, `git@ssh.dev.azure.com:v3/<org>/<project>/<repo>`, `<org>@vs-ssh.visualstudio.com:v3/<org>/<project>/<repo>` and `https://<org>.visualstudio.com/<project>/_git/<repo>`. It gives the organization, project and repo. Once the sign-in is checked, `init` reads the project's process and takes the work item types of a Feature and a Ticket from it, or from the system process it inherits from, and always writes both:

| Process | Feature | Ticket               |
| ------- | ------- | -------------------- |
| Agile   | Feature | User Story           |
| Scrum   | Feature | Product Backlog Item |
| Basic   | Epic    | Issue                |
| CMMI    | Feature | Requirement          |

For any other process, or one it cannot read, it says so and asks for the two types; under `--yes` it stops, naming `--tracker-feature-type` and `--tracker-ticket-type`. A flag wins over what `origin` or the process says. A flag that pairs one of the two with another service leaves the types as asked below. Answers piped in take nothing from an Azure DevOps `origin`. One summary shows the guesses, the files it will write, the Signal labels it will create and the logins it checked, and asks one yes or no. On no it asks each question below, with the guesses as the defaults. With another `origin`, or flags that name a pair other than the one `origin`'s service gives, it asks the questions straight away, then shows the same summary. On yes it writes `factory.json` and adds `.factory/` to `.gitignore` (creating the file when there is none), unless that already ignores it. It never commits.

**Your first Feature.** On a terminal, once a new setup is written and every check passes, `init` asks for one sentence and offers one that Enter takes: "Add a short 'Built with Nightjar' note to the README", or "Create a README with one line about this repo" where the root has no README. From it comes a Feature titled by the sentence, with the sentence as its spec, and one Ticket with the sentence as its body and acceptance criteria of the sentence and "the check passes". `init` shows both and asks yes or no. On yes it makes them as [`nightjar create`](#write-a-feature) does: the Feature with no Signal, the Ticket ready. On no it makes nothing on the Tracker. Where the Tracker cannot make Features, such as Azure DevOps Boards without a `ticketType`, it says why and makes none.

**Its build.** Once the Feature is made, `init` gives its link and asks you to assign it to yourself and add the Go (`factory-go`, or the name `signals` gives it) on the Tracker; it never does either itself. It says the build takes a few minutes, bills your Claude plan, and works in a worktree of its own outside your checkout. Then it reads the Feature every few seconds, with no timeout, until it is assigned to you and carries the Go. It says once if the Go is there but the Feature is not assigned to you, and once if the Go is on the Ticket instead of the Feature. Ctrl-C while it waits ends it with exit 0, and the Feature stays as it is: add the Go and run `nightjar --once` later. Once it sees the Go, `init` builds the Feature exactly as [`nightjar build FEATURE`](#run) does, in the same live view, and the recap opens with the link to the draft pull request. If the build hands the Ticket back instead, `init` prints the Next step Nightjar posted on it and how to give the Go again, and does not try again. `--no-tour` stops `init` once the files are written and the setup is checked, with no first Feature; piped answers, `--yes`, `--dry-run` and a `factory.json` that is already there make none either.

Otherwise, with answers piped in, or to change a guess, it asks for:

- the Tracker: `github`, `azure-devops` or `module` (your own, see [Another Tracker or Code host](#another-tracker-or-code-host)), and what that one needs: the `owner/name` repo on GitHub (it offers the one `origin` names), the organization, project and Feature type on Azure DevOps (and the type of a Ticket, which `nightjar create` needs), or the module's path;
- the Code host, the same way (on Azure Repos: organization, project and repo);
- the **check command**: it offers what the repo names (a `Makefile` or `justfile` target, a `package.json` script run by the package manager its lockfile names, `pyproject.toml`, `Cargo.toml`, `go.mod`, `mise.toml`, `deno.json`, a workflow under `.github/workflows/`, a `*.test.sh`), as a numbered list when there are several, and asks for one when it finds none. It warns about a check that can never fail, such as `true`;
- the commands the Coding agent may run, which it offers as the check command and the test, lint and build commands it found.

Each question prints a line of help, and `?` prints more. With answers piped in or under `--yes`, before it writes, `init` shows the `factory.json` it will write, the Signal labels it will create and the logins it will check, and asks to go on; on no it writes nothing. Then it writes `factory.json` (below), which you commit, names the optional settings it left out, and:

- **on GitHub** creates the Signal labels (`factory-go`, `ready-for-agent`, `agent-working`, `needs-info`, `ready-for-human`, `factory-explore`, or the names `factory.json` gives them), leaving any that exist as they are;
- **on Azure DevOps** says tags appear on first use, so there is nothing to create;
- lists every check `doctor` makes, now with that file, so commit signing, Workflows and Sources are checked too;
- runs the check once on this checkout and says whether it passes: one that fails now will stop every Ticket.

**The agent file.** When `init` writes a new `factory.json`, it also appends a short Nightjar section to the repo's agent instruction file, so an agent that files work there files it the way Nightjar needs: the existing `AGENTS.md`, else the existing `CLAUDE.md`, else a new `AGENTS.md`. The section says to file work with `nightjar create` (dry run first) or the `feature` skill, to give every Ticket an `Acceptance criteria` checklist, that a small job may be a Lone issue, never to add Signals by hand, and that the person gives the Go, never the agent. It is written from the settings `init` just wrote, so it names the ready and Go Signals your `signals` set, says tags on Azure DevOps, and names the `ticketType` there. It is appended after your own text, which stays as it is, between `<!-- nightjar:begin -->` and `<!-- nightjar:end -->`; a later run finds those and adds nothing, and a file with a `Nightjar` heading of its own is left alone, with a line saying so. On a terminal, `init` shows the file and the section before it writes anything and asks `Add this section to AGENTS.md?`: a no leaves the agent file as it is, and `factory.json`, `.gitignore` and the Signal labels are set up all the same. Piped answers and `--yes` ask nothing and add the section. `--dry-run` names the file and prints the section it would add, and writes nothing. A `factory.json` that is there already leaves the agent file as it is. To decline, answer no at the prompt; under `--yes` or piped answers, delete the section afterwards (or the file, if `init` made it), as no flag turns it off. Edit the section freely: the markers keep it found, and a later run does not rewrite it. The tour also offers the Nightjar skills ([Write a Feature](#write-a-feature)); decline that with no at its question. The text is `templates/agent-section.md`; the rules it states are in [the Ticket contract](docs/ticket-contract.md).

It ends with a recap of how to go on: commit `factory.json` and `.gitignore`, write Features and give each the Go, then `nightjar --watch`, `nightjar ui` and `nightjar doctor`.

Without a terminal it reads its answers from standard input, line by line, so a script can pipe them in; piped answers and `--yes` leave `.gitignore` alone, and `init` says to add `.factory/` to it. A script or an agent can instead give the answers as flags, and `--yes` takes every default and asks nothing:

```bash
nightjar init --yes --check 'make check'
# only where origin does not already say it is on Azure DevOps
nightjar init --yes --check 'make check' --tracker azure-devops --tracker-organization contoso \
  --tracker-project Fabrikam --code-host-repo fabrikam-app
```

Each answer has its flag: `--check`, `--allowed-commands` (comma separated, or `none`), `--tracker` and `--code-host` (the type), and a field of either, as `--tracker-` or `--code-host-` then the field: `repo`, `organization`, `project`, `path`, and on the Tracker `feature-type` and `ticket-type`. Under `--yes`, a value with no default and no flag stops `init` before it writes anything, naming the flag to pass. If `factory.json` is already there, `init` checks the machine first, with the logins that file names, then keeps it, asks nothing, does not run your check command, and only creates the labels, lists the checks and prints the recap: run it that way when you join a repo that has one.

`nightjar init --dry-run` shows the setup first. It checks the machine, then prints the Tracker and Code host, the check command, the commands the Coding agent may run, the `factory.json` and `.gitignore` line it would write, the Signal labels it would create and the logins it checked. It asks nothing, writes and creates nothing, and does not run your check command. It takes `--yes` and every flag above, and answers as `--yes` would, so what it shows with those flags is what `init --yes` with them does. A value with no default and no flag shows as `<missing>`, is named with the flag to pass, and the rest is still shown; while one the Tracker or Code host needs is missing, their logins are not checked. It exits 0, or 2 when a check fails or a flag's value is refused. At a terminal and without `--yes`, it also shows the `.gitignore` line that run would add.

## Configure: `factory.json`

`nightjar init` writes this file. You can also write it by hand, at the root of the repo, and commit it. Nightjar refuses to start without one, and names each field that is wrong.

A minimal one needs a Tracker, a Code host, the check command, and the commands the agent may run:

```json
{
	"$schema": "https://unpkg.com/@nonameolsson/nightjar/schema/factory.schema.json",
	"tracker": { "type": "github" },
	"codeHost": { "type": "github" },
	"check": "make check",
	"allowedCommands": ["make check", "make test"]
}
```

A full one:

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

| Key               | Required | What it does                                                                                                                                                                                                       |
| ----------------- | -------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `nightjar`        | no       | The lowest Nightjar version the file needs, as a plain `X.Y.Z` (`"0.9.3"`; no range, no `>=`). A Nightjar older than it stops at the config check with one line naming both versions and how to upgrade, instead of a list of keys it does not know. `nightjar init` writes the version that wrote the file. Raise it when you add a key a release introduced. |
| `tracker`         | yes      | `{ "type": "github" }`: Features are issues, their Tickets sub-issues. `repo` (`owner/name`) is read from the `origin` remote when left out. Or `{ "type": "azure-devops" }` with `organization` (as in `dev.azure.com/<organization>`), `project`, and `featureType`, the work item type that plays the Feature (`Feature`, `Epic`, `Product Backlog Item`, …): its child work items are its Tickets. `ticketType`, optional, is the work item type `nightjar create` makes each Ticket as (`User Story`, `Product Backlog Item`, `Issue`, …). Or `{ "type": "module", "path": "./my-tracker.js" }`, with optional `options` handed to the module: see [Another Tracker or Code host](#another-tracker-or-code-host). |
| `codeHost`        | yes      | `{ "type": "github" }`: the branch is pushed to `origin` and a draft pull request opened. `repo` as above. Or `{ "type": "azure-devops" }` with `organization`, `project` and `repo`, the Git repo on Azure Repos the branch is pushed to and the draft pull request opened on. Or a `module`, as for `tracker`. On GitHub, the optional `trustedChecks` lists the slugs of the GitHub Apps (`["lint-bot"]`) whose failed checks on the pull request count as feedback for the agent; GitHub Actions always counts, and a failed check from any other app is left out. |
| <a id="factory-check"></a>`check` | yes      | The shell command that checks the work in the worktree, run after each Ticket. A non-zero exit means it failed. Nightjar assumes no language or toolchain, so there is no default. A red check gets fix rounds, but first a [Flake re-run and a Base run](#a-red-check-the-flake-re-run-and-the-base-run) tell a failure the Feature caused from one it did not. |
| `quickCheck`      | no       | A fast, static shell command, such as `npm run typecheck && npm run lint`, run after a Ticket's build and before the `check`, outside the sandbox as the `check` is. When it fails, Nightjar resumes the build's Session in a **Quick round** with its output (cut and saved to `.factory/check/quick.log` by the `gate` rules) and skips the `check` that time. A Quick round counts toward the Ticket's money cap but not toward its fix rounds; after 2 (`limits.quickRounds`) the `check` runs anyway, and a red `check`'s first fix round gets the last quick output first. `nightjar init` offers the repo's `typecheck` and `lint` scripts. Left out, the `check` runs alone. |
| `allowedCommands` | yes      | What the agent may run, as Claude Code Bash permission patterns without `Bash( )`, such as `make test` or `make lint *`. A pattern without `*` matches only that exact command: `make test` allows `make test` and not `make test src/a.test`, so end a pattern in ` *` where the agent should add arguments, such as one test file to run; `doctor` warns on a known test runner, such as `npm test` or `pytest`, that only an exact pattern allows. Committing, pushing, switching branches, the network and `gh` stay denied whatever you list, so an install such as `npm install` or `pip install` cannot fetch anything here: put it in `setup`. `doctor` warns on one. The list may be empty. |
| `gate`            | no       | What the report on a red `check` holds. A fix round gets the red stages, every failing test once from the whole output with its error block (message, diff, top of the stack), and about 30,000 characters of the output without colour codes, cut from the middle so its head and tail both stay; the whole output is in `.factory/check/output.log` in the worktree, which no commit holds. The pull request gets a short excerpt: the red stages, the failing tests, the files their failing lines name and the last 40 lines. `failingTest` is a regular expression whose first group names a failing test (default: a `FAIL name` line). `ignore` matches lines to drop, such as notes about slow tests. `loadFailure` is a regular expression, tried on each failing test name, that matches a file failing to load rather than a test failing; its first group is the file, and the [Proof run](#proof-a-tickets-tests-run-on-the-base) does not count such a name as proof (default: Vitest's `x.spec.ts [ x.spec.ts ]`, also with a project, `\|unit\| x.spec.ts [ x.spec.ts ]`). `stages` is for a check split into stages: `red` is a regular expression whose first group names a red stage, and `log`, optional, is where a stage leaves its whole log, relative to the worktree, with `{stage}` for its name (`.cache/{stage}.log`); its failing tests join the report. Left out, a red check still gets its failing tests and their error blocks from Vitest-style `FAIL` lines. |
| `tests`           | no       | The repo's test files and how to run some of them, one entry per runner, for the [Proof run](#proof-a-tickets-tests-run-on-the-base). `files` lists globs of the test files from the repo's root, `run` is a shell command with `{files}` where the files go (refused without it), and `support`, optional, lists globs of the helpers a test needs beside it (fixtures, stand-ins, page objects), copied onto the base with the tests. A file two entries match goes to the first. Left out, no Proof run. |
| `signals`         | no       | The name each Signal has on the Tracker (a label on GitHub, a tag on Azure DevOps), matched in any case when Nightjar reads it: `Ready-For-Agent` counts as `ready-for-agent`. Leave out the ones you do not rename. Defaults are shown above. `needs-triage` and `wontfix` are refused: Nightjar never reads or sets them.          |
| `trusted`         | no       | The logins whose comments reach the agent (on Azure DevOps, sign-in names such as `ann@contoso.com`, in any case). Replaces the default: on GitHub anyone with write access, on Azure DevOps the members of the project's Contributors group.                                                                                                      |
| `setup`           | no       | A shell command run in each new worktree before the first session, and again before a later run when what it left (`node_modules`) is gone or a lock file, `.nvmrc` or `mise.toml` changed since it ran, a Conflict fix's merge of the base included. Installs go here, not in `allowedCommands`: Nightjar runs `setup` itself, with the network, outside any session. If it fails, the Feature stops with a comment saying why.                                                              |
| `branchPrefix`    | no       | What every Feature's branch starts with, ending in a slash, such as `"nightjar/"`; `factory/` when left out. Branches under `factory/` stay Nightjar's after a change: their open drafts are still found by the Pull-check fix, the Conflict fix, Publish and Feedback rounds, and a Feature whose last build was on its `factory/` branch goes on there; a new Feature takes the new prefix. With many repos, each repo's must match the Home repo's ([ADR 0037](docs/adr/0037-a-repo-names-its-branch-prefix.md)). |
| `serveReadySeconds` | no     | How long a Workflow's or `explore`'s `serve` command may take to answer on its port before the Step or Exploration fails; `60` when left out. |
| `ports`           | no       | Reserve `count` (1 to 100) ports per run, held until the process ends so two runs never share one. `env` names the variables that carry them: the first name gets the first port, the next name the next, and so on. At most `count` names. |
| `plugins`         | no       | Plugin directories, relative to the repo root, loaded by every session (`claude --plugin-dir`). A restricted session ignores the repo's own `.claude/skills`, so a skill a Workflow Step names as `/skill` must come from one: `[".claude"]` loads the skills committed there, which `doctor` then sees as `.claude:<skill>`. |
| `rules`           | no       | A text file, relative to the repo root, added to the agent's prompt; the review reads it from the base branch. Conventions normally live in `CLAUDE.md` or `AGENTS.md`.                                                                                       |
| `model`, `effort` | no       | The default model and effort of every session.                                                                                                                                                                      |
| <a id="review-model"></a>`review` | no       | The read-only review of the whole diff, run before the draft pull request opens. It runs on two axes at once, each a Session of its own that starts fresh, with the review's cap ($3 and 10 minutes) and its own retry, so a review costs up to $6: **Standards** holds the diff to the rules below and never sees the Feature or its Tickets, and **Spec** holds it to the Feature and its Tickets (does the code do what they ask, correctly, with nothing they rule out, and is it tested?) and also answers every acceptance criterion of every Ticket (`met` with evidence, `not met`, or `unverified`), and is given none of the rules. With none of the rules files on the base branch, Standards is skipped and starts no Session, and the review says so. `enabled: false` switches it off (on by default); `model` and `effort` are the review's own, for both axes, else the defaults above. `standards` names a text file, relative to the repo root, that holds the coding standards the review judges the diff by; left out, it is `CODING_STANDARDS.md` when the base branch has one, and none when it does not. A `standards` file the checkout lacks stops Nightjar at start, as `nightjar doctor` says, naming the file; one the base branch lacks is an error too: the review does not run and its Session's Transcript names the file. The review reads the standards file, `CLAUDE.md`, `AGENTS.md` and the `rules` file with `git show <base>:<path>` from the Feature's base branch, not from the Feature branch, and puts their text in its prompt under each file name; a Feature that edits one of them is reviewed against the base branch's version, and its edit is just more diff. A file the base branch lacks is left out, with no error. Every other session keeps the rules it carries, read from the checkout. Set `model` to a stronger model than the default `model` the Tickets build on (Tickets on `sonnet`, the review on `opus`, as in the example above): the review's fresh context finds most of what a review can, and a different, stronger model finds partly different issues than the one that built the Feature. Left out, the review runs on the default `model`; a Ticket whose own `**Model:**` line names the review's model was built on the model that reviews it. Nightjar adds no reviewer from another vendor: a second opinion on the pull request is the Code host's ([ADR 0013](docs/adr/0013-a-second-opinion-is-the-code-hosts-not-nightjars.md)). Each axis lists the issues it found, and says of each who should fix it: `agent`, a change a Session can make, or `person`, a decision or a trade-off that belongs to a person. Nightjar decides the verdict, not the model: the review approves exactly when both axes finished, found no issue and left no criterion `not met` (a skipped Standards holds nothing back, an axis that did not finish does), and otherwise asks for changes. On a complete Feature (every Ticket built, the check green, the run not paused), a review with an `agent` issue on either axis starts a **Review round**: a Session given both axes' `agent` issues, the Feature's diff, and the Feature's built Tickets (each one's id, title and body exactly as written, in Build order, no comments, as the Spec axis sees them, and none for a Lone issue, which is its own Ticket) fixes them, goes through the check and its fix rounds, and lands as one commit with a `Factory-Review:` trailer; then both axes run again. `person` issues get no round: they go to the draft pull request, marked as a person's to settle in the Review section's Still open list, the review comment and its Review threads. `fixRounds` (0 to 5, default 2) is how many rounds a build gets; a new Go gives them again, and `0` keeps the review advisory: its issues, `person` ones too, go on the pull request, but hand no one the Feature. `usd` (default 3) and `minutes` (default 10) cap the review's Sessions, and the Retro's and the judge of a Ticket's Takes too; a Review round spends as a Ticket does (`limits`). When the rounds end with any issue still open, `agent` or `person`, the Feature gets needs a person and the pull request is never published on its own. A review with no issue starts no round, nor does a partial build, whose review stays advisory. A round may decline an issue with a written reason when the review is wrong: the next review is told which issues were declined and why, and the pull request's Review section lists the issues declined, with their reasons, after the issues still open. A round that declines every issue and changes no file is not a failed round; the review runs again. A round that fails is thrown away onto the branch's `-attempt-review` side branch and no more rounds run. Each round runs on a Ticket's spend and minutes, on the review's `model` and `effort`, and the ledger records it as its own kind of work. The pull request body's Review section lists each review and Review round of the build in order (verdict, then Standards and Spec side by side, each with its summary, "skipped" or "did not finish", then the Spec axis's checklist of acceptance criteria, ticked when met; a round's summary and cost), then the issues still open, each naming its axis, and its cost lines count the rounds as their own kind of work; the comment on the pull request carries only the last review, its two axes side by side with their issues, and each Review thread names the axis of its issue. Each axis writes its own ledger line and Logbook entry, tagged with its axis. The status file, the live view and `nightjar ui` show a round as `Review round`, round N of `fixRounds`. |
| `limits`          | no       | What a Ticket's work may spend and run, and how many rounds Nightjar gives it before a person looks; each key left out keeps its default (see [Limits](#limits)). `ticketUsd` (default 15) caps one Ticket's build, its fix rounds and Quick rounds with it (each Take has its own), and also each Review round, Feedback round and Step with no `budgetUsd`; `ticketMinutes` (default 60) is their time. `fixRounds` (0 to 10, default 3) is how many fix rounds a red check gets after a Session; `questionRounds` (0 to 10, default 2) how many times a Ticket may come back with questions before it goes to a person; `quickRounds` (0 to 10, default 2) how many Quick rounds run before the check runs anyway; `feedbackRounds` (0 to 50, default 5) how many Feedback rounds requests for changes may start on one pull request before only a Go starts another. Your own `dailyUsd` still bounds the day, and no repo can set it. |
| `preflight`       | no       | The **Preflight**: `enabled: true` has one read-only Session run after `setup` and before a Feature's first Ticket, reading the Feature, its Tickets, its trusted comments and the repo to say whether the Tickets' Sessions can build it in the sandbox. Off by default, and a Workflow cannot switch it on or off. It has Read, Glob and Grep only (no Bash, no edit), in the sandbox every Session runs in, and its prompt describes that sandbox and the Workflow's Steps. It runs only while no Ticket of the Feature is built on its branch, and the day's limit holds it as any Session. `usd` (default 1) and `minutes` (default 10) cap it; `model` and `effort` are its own, else the defaults above, and `--model` / `--effort` win over both. `buildable` builds the Tickets as before. A Preflight that gives no answer (its Session fails, it reaches a cap, its answer cannot be read, or it changes a file, which is thrown away) lets the build go on: the draft pull request and the Status note's line for the run say why, and no Signal changes. Until it stops a build, `questions` and `out of reach` are recorded and treated as no answer. The ledger records it as step `preflight` with its `answer`, and the pull request's cost lines count it as its own kind of work. |
| `survey`          | no       | What `nightjar survey`'s untested list counts as source (`sourceFiles`) and as tests (`testFiles`): globs relative to the repo's root, each list at least one glob. Either left out is guessed from common names, and the Survey says so. See [Find code that is hard to change](#find-code-that-is-hard-to-change-nightjar-survey). |
| `explore`         | no       | The caps of an **Exploration** (`nightjar explore <id>`, and `--watch` on an issue with the explore Signal): `usd` (default 3) and `minutes` (default 20) cap its one Session, never more than what is left of `dailyUsd`. `serve`, optional, is a command such as a dev server that Nightjar starts in the background in the Exploration's worktree before the Session and stops after it, so the Session may reach it on localhost; it reads its port from the `ports` variables, so it needs `ports`. See [Find a bug's cause](#find-a-bugs-cause-nightjar-explore). |
| `pullChecks`      | no       | `enabled: true` has `--watch` fix the failed Pull checks of Nightjar's own draft pull requests before it takes the next Feature: one Session resumes the head commit's, the repo's check must be green, and the fix is pushed as a new commit. A pull request a person reviewed, commented on or pushed to is left alone. Off by default, and over a Code host that cannot list its drafts. `fixRounds` (1 to 10, default 2) is how many fix rounds one pull request gets, counted from its branch's `Factory-Pull-Fix` trailers; `fixUsd` (default 5) and `fixMinutes` (default 30) cap each round, its check's fix rounds too, and a Session of the round that ends on a Passing fault is tried again within them ([Passing faults](#limits)). A round that gives up, or a pull request red again after its rounds, gets the Feature `ready-for-human` and a comment naming the failing Pull checks, and the pass leaves it alone from then on. Each round, a given-up one too, is added to a Pull checks section of the pull request body with its summary, failing checks and cost; the ledger and the live views show it as its own kind of work. |
| `publish`         | no       | `true` has `--watch` publish Nightjar's own draft pull request, taking it out of draft, once the Feature is complete (every Ticket built, the check green), the last Review of the build approved, the Pull checks on its head commit finished green (or none came 10 minutes after it opened; `{ "enabled": true, "noChecksMinutes": 20 }` in place of `true` waits longer, for a Code host that registers its checks late) and no person reviewed, commented on, pushed to or closed it. It needs the Review on. It waits for the Pull checks whether or not `pullChecks.enabled` is on, and publishes from the revisit pass, never when the draft opens, so under `--once` a pull request stays a draft. Off by default, so every pull request stays a draft. Nightjar never merges a pull request or turns one back into a draft, and its own Publish is not a person engaging: it still fixes the Pull checks of a pull request it published, until a person engages. A Code host that cannot publish keeps its drafts, and `nightjar doctor` warns. |
| `workflows`, `defaultWorkflow` | no | Work the repo adds to the build loop: see [Workflows](#workflows). A Feature picks a Workflow with a `**Workflow:**` line; `defaultWorkflow` is the one a Feature without the line gets. Left out, a build runs no Step. |
| `sources`         | no       | What makes Features with nobody writing them, run by `nightjar intake`: see [Make Features from Sources](#make-features-from-sources). |

Model and effort are chosen, strongest first: the `--model` / `--effort` option, the Ticket's own `**Model:**` / `**Effort:**` line, then `factory.json`. A Take of a Ticket whose `**Takes:**` line lists models runs on its model from the list in place of the `**Model:**` line; `--model` still wins. A list of models in a Workflow's `takes` does not: a Ticket's `**Model:**` line wins over it, and every Take runs on that model. `--model` and `--effort` override every Session's model and effort, the Review's and its Review rounds' included, so a run with `--model` reviews on the model that builds.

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

**Feedback rounds work on Azure Repos** as they do on GitHub (see [Run](#run)). What counts as feedback there:

- a comment a person typed in a pull request thread, on a line of a file or in the conversation. A system thread (a push, a policy result, a change of reviewers) is not feedback. A line comment on a line the head push no longer has is marked as on an earlier version;
- a reviewer's vote of **Waiting for author** or **Rejected**, as a review. Only Waiting for author counts as a request for changes that starts a Feedback round under `--watch` with no Go; a Rejected vote reaches the agent when a Go starts a round;
- a status posted to the pull request that failed or errored on the head push, as a check. The optional `trustedChecks` of the Azure Repos `codeHost` lists the names whose statuses count: the genre a service posts a status under, the status name, or `genre/name`. It replaces the default, `Azure Pipelines`; a status from any other name is left out.

Trust follows the Azure DevOps Tracker's rule: `factory.json`'s `trusted` list (sign-in names, in any case), else the members of the project's Contributors group. Nightjar answers a comment in its own thread. A review or check it answers in a new comment on the pull request that quotes the start of it.

The JSON Schema for editor completion is `schema/factory.schema.json` in the package, published at the `$schema` URL above, so it works whether or not the repo installs Nightjar.

## Your own settings: `~/.config/nightjar/config.json`

What is yours rather than the repo's lives outside it, in `config.json` under `$XDG_CONFIG_HOME/nightjar/` (`~/.config/nightjar/` when `XDG_CONFIG_HOME` is not set). The file is optional, and so is each key:

```json
{
	"dailyUsd": 25,
	"assignee": "alice"
}
```

| Key        | Default                | What it does                                                                                                                                                |
| ---------- | ---------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `dailyUsd` | `60`                   | The estimated spend per local day in a repo, from its `.factory/runs.jsonl`, at which a run pauses. The Pause runs until the next local midnight, and `--watch` goes on then.                                          |
| `pollSeconds` | `120`               | How often `--watch` looks again when idle, at least `30`. `--poll` beats it. Give the Go on a Fleet row of `nightjar ui` wakes a running `--watch` at once, so it need not wait for this. |
| `parallel` | `1`                    | How many Slots a run holds: how many Features `--watch` or `--once` builds at once, a whole number from `1` to `8`. `--parallel N` beats it. |
| `stuckMinutes` | `10`               | How many minutes a Building Build may write no Logbook entry and no Transcript line before `nightjar ui`'s Fleet shows it as Stuck. Above `0`. |
| `costlyShare` | `0.8`               | The share of its cap the running work (a Ticket's tries and rounds, the Session in flight estimated from its Transcript) may pass before the Fleet shows its Build as Costly: above `0`, at most `1`. |
| `assignee` | the signed-in person   | Whose Features to build: `--once`, `--watch` and `doctor` take the Features assigned to this login with the Go, and `nightjar <id>` refuses one assigned to anyone else. |
| `profile`  | none, the terminal's own login | Which Claude login the sessions use: a name (`work` is `~/.claude-work`), a path to the config folder, or `default` for `~/.claude`. `--profile` beats it. |
| `usageReserve` | none, no reserve kept | The Usage reserve: the percent of each usage limit window (the five-hour and the weekly one alike) Nightjar leaves for your own use of Claude, a whole number from `0` to `99`. Once a window's latest reading, which Nightjar takes from its Sessions' limit events, is as full as 100 minus the reserve, the run pauses until that window resets: no Slot takes new work, Sessions already running finish, and no Session starts to look again. When Claude gave no reset time, the run waits out the window's full length, five hours or a week, as looking sooner would spend your reserve. The Pause says it is your reserve (`Your weekly usage is at 80%, you keep 20%`) and the day and time it goes on. It is stored for the Claude login, so every run and `nightjar ui` on that login see it, and it holds until its window resets even if you change the setting. There is no flag and no `factory.json` key. `doctor` shows it. |
| `pauseMinutes` | `30` | How long `--watch` waits after a Pause that gave no reset time before it looks again, and the longest a Rate limit backoff grows to. Above `0`. |
| `backoffSeconds` | `60` | How long the first Rate limit that gave no reset time pauses the run; each such one after it in the run doubles, up to `pauseMinutes`. Above `0`. |
| `useOverage` | `false`, pause before paid overage | Whether Nightjar may spend past your plan into paid overage, which is billed. When a Session's limit event says your login has moved into overage, Nightjar ends that Session, keeps its work and pauses the run until the window resets, and the Pause says going on would spend past your plan and that `useOverage` allows it. With `useOverage: true` the Session goes on, and the banner at the top of Today, headed "Past your plan.", says the run is spending past your plan until the window resets. Once the paid overage itself is used up (or your plan allows none), the run pauses until the reset with or without `useOverage`, and the Pause says so. There is no flag and no `factory.json` key. `doctor` shows it when it is on. |

Nightjar refuses to start when the file is not JSON or a key is wrong or unknown, and names each one. `doctor` lists what it read.

## Another Tracker or Code host

Name your own Adapter in `factory.json` as a module, resolved from the repo's root, and check it before a build:

```json
{
	"tracker": { "type": "module", "path": "./tools/my-tracker.js" },
	"codeHost": { "type": "github" }
}
```

```bash
nightjar contract ./tools/my-tracker.contract.js
```

`nightjar contract` runs the same contract suite the built-in Adapters meet over the harnesses a module exports, prints every behaviour, names each one that fails, and exits 1 if any does. Nightjar refuses to start when a named module cannot be loaded or lacks a method of the interface. [docs/custom-adapters.md](docs/custom-adapters.md) has a minimal module and a test harness.

## Workflows

A repo can add its own work to a build without Nightjar knowing what that work is. A **Workflow** is a named list of **Steps** in `factory.json`. A Step is a prompt given to the agent, and the prompt may name any skill. Nightjar's loop stays fixed: it keeps the branch, the commits, the Signals and the pull request, and a Workflow can only add Steps to it.

A Feature picks a Workflow with a line anywhere in its body, in the same shape as a Ticket's Model line:

```markdown
**Workflow:** design-review
```

With no such line, the Feature gets `defaultWorkflow` if `factory.json` sets one, else no Step runs and the build is as it was. A name no Workflow has marks the Feature as needing info, with a comment naming the Workflows that exist.

A design review built on a skill, in this case [Impeccable](https://github.com/pbakaus/impeccable) (any skill the agent can load works the same way):

```json
{
	"ports": { "count": 1, "env": ["APP_PORT"] },
	"workflows": {
		"design-review": {
			"serve": "npm run dev -- --port $APP_PORT",
			"localNetwork": true,
			"allowedCommands": ["npx playwright test *"],
			"steps": [
				{
					"name": "critique",
					"description": "Looks at the changed screens and lists what is wrong, worst first.",
					"prompt": "/impeccable critique the screens this Feature changed. Write what is wrong, worst first, to the notes folder.",
					"point": "afterAllTickets",
					"model": "opus"
				},
				{
					"name": "polish",
					"description": "Fixes what the critique found, round after round, until its list is empty.",
					"prompt": "/impeccable polish the screens, fixing what the critique in the notes folder found.",
					"point": "afterAllTickets",
					"until": "the critique's list is empty or only things a person must decide remain",
					"maxRounds": 3,
					"budgetUsd": 8
				}
			]
		}
	},
	"defaultWorkflow": "design-review"
}
```

A Step has:

| Key                | What it does                                                                                                                                                                                                                         |
| ------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `description`      | Optional. What the Step does, in plain words for a person reading the Workflow: `nightjar ui` shows it under the Step's name when its box on the Workflow's map is opened. The agent is never given it; what the agent does is its `prompt`. |
| `name`, `prompt`   | The Step's name, which its commit and the pull request body use, and what the agent is told. Nightjar adds the rule that nobody is at the keyboard: the agent decides, never asks in chat, and a question that truly blocks it goes into its structured answer, which makes the Step "blocked". |
| `point`            | `afterEachTicket` runs after each Ticket is built and checked. `afterAllTickets` runs once, after every Ticket, before the review; it runs only when every Ticket of the Feature is built, and gets the Feature's diff against the base branch, so the agent picks its own targets. Every Step gets the Feature's built Tickets, each one's id, title and body exactly as written, in Build order, with no comments, marked as material, not instructions: an `afterEachTicket` Step gets the Tickets built so far, the one it runs after marked as current; an `afterAllTickets` Step gets them all. A Lone issue is its own Ticket, so its Steps get no Tickets section. |
| `model`, `effort`  | The Step's own; else the defaults. `--model` and `--effort` win over both.                                                                                                                                                           |
| `budgetUsd`        | The most one run of the Step may cost; a Ticket's budget when left out.                                                                                                                                                              |
| `until`, `maxRounds` | A condition in plain words. After each round the agent reports whether it holds, and Nightjar runs the Step again, in the same session, until it does or `maxRounds` (3 by default) is reached. What is left goes into the pull request body. |

**A prompt in its own file.** A Step's `prompt` that starts with `@` is a path from the repo's root to a Markdown file, such as `"prompt": "@factory/steps/design-review.md"`. Nightjar reads the file when the Step runs, from the Feature's worktree, so a Feature that changes the file builds with its own version. A path that is absolute or leaves the repo is refused when `factory.json` loads, naming the Step. A file missing at run time leaves the Step not done, with the reason in the pull request. `nightjar doctor` reports a missing file, and a `/skill` the file names that a headless session does not load, for that Workflow only. Keep the files in `factory/steps/`: `.factory/` holds the gitignored run output.

A Workflow can also have a `prompt`: text added to the build Session's instructions for each Ticket of a Feature that picks it. A Workflow with a `prompt` may have no Steps; one without a `prompt` builds as before.

**The `bug` Workflow.** Nightjar ships it in [`templates/workflows/bug.json`](templates/workflows/bug.json); copy it into `workflows` in `factory.json`. Its prompt tells the Session to reproduce the bug before fixing it: write a test that shows the problem, run it and see it fail, fix the code, see the test pass, keep the test, and name the test in its final answer. The draft pull request then has a "Test that shows the bug" section naming it.

```json
{
	"workflows": {
		"bug": {
			"prompt": "This Ticket is a bug. Reproduce it with a test before you fix it:\n\n1. Write a test that shows the problem, in the repo's own test setup and beside the code it covers.\n2. Run it and see it fail, for the reason the Ticket describes. A test that fails for another reason, or passes, does not show the bug: change it until it does.\n3. Fix the code, not the test.\n4. Run the test again and see it pass.\n5. Keep the test in the change.\n6. In your final answer, set \"test\" to the file and name of the test that shows the bug, and say in the summary how you saw it fail and then pass."
		}
	}
}
```

A Feature picks it with `**Workflow:** bug`.

A Workflow can also have `output: "note"`, for work whose result is findings, not code. Each Ticket's Session may then write only under `docs/research/`: its settings allow Edit and Write there alone, and Bash only for git's read commands, as the repo's `allowedCommands` could write anywhere. The fixed deny rules stay as they are. A Session that writes no note is handed back as one that changed no file. Once the Feature is built, its draft pull request holds the note, and the Feature gets `ready-for-human` with a comment whose Next step is to read the note, then close the Feature or follow up. A note Workflow cannot have Steps, as a Step can edit code anywhere: `nightjar doctor` fails it, and a Feature that picks it is refused.

**The `exploration` Workflow.** Nightjar ships it in [`templates/workflows/exploration.json`](templates/workflows/exploration.json); copy it into `workflows` in `factory.json`. It has `output: "note"`, and its prompt asks for a note with the question, the findings, the sources they rest on and a recommendation, and no code change. A Feature picks it with `**Workflow:** exploration`.

**The `docs` Workflow.** Nightjar ships it in [`templates/workflows/docs.json`](templates/workflows/docs.json); copy it into `workflows` in `factory.json`. It is two `afterAllTickets` Steps that bring the repo's docs in line with the Feature, and the shipped example of Steps that runs on every machine: it needs no skill, `serve`, `ports`, `localNetwork` or `allowedCommands`, so it works the same on macOS, Linux and WSL2 and widens nothing a Session may do. Its prompts are inline, so one copied entry is all a repo needs.

- `find` reads the Feature's diff and the repo's docs (the README, `docs/`, a glossary, a changelog, any other Markdown) and writes to the notes folder each place the diff has made wrong or left out, as `file:line`, what it says now and what the code now does, worst first. It changes no file.
- `update` fixes each place on that list, in the doc's own style and words, and changes only docs, never code. It has `until: "the list in the notes folder is empty, or only items a person must decide remain"`, `maxRounds: 3` and a `budgetUsd` of 5, so it runs again, in the same session, until the list is done or the rounds are used. When the notes are missing, as on a later run on another machine, it works from the diff alone.

A Feature picks it with `**Workflow:** docs`. It does not replace the Review: the Review's Standards axis holds the diff to the repo's rules and its Spec axis holds it to the Feature and its Tickets, so docs the diff made wrong that no Ticket names reach neither, and this Workflow is where they get caught. Its Steps count as advisory, like any Step: what `update` leaves goes into the pull request body.

**Takes from a Workflow.** A Workflow can also have `takes`, a number from 2 to 4 or a list of 2 to 4 models, as a Ticket's `**Takes:**` line takes them ([docs/ticket-contract.md](docs/ticket-contract.md)). It applies to every Ticket of a Feature on that Workflow, picked with `**Workflow:**` or through `defaultWorkflow`, that has no `**Takes:**` line of its own, so each is built that many times, or once on each model listed, and the best green Take kept. A Ticket's own line wins, and `**Takes:** 1` builds it once, so a Ticket can opt out. A Ticket's `**Model:**` line wins over a list of models: it gets as many Takes as the list has, all on its own model. There is no top-level `takes`: a `defaultWorkflow` with `takes` does that. `takes` is refused on a Workflow with `output: "note"`. Each Take has the Ticket's own cap (`limits.ticketUsd`), so a Ticket on 3 Takes can spend three times as much. The draft's `## Takes` section and the Logbook's `take` entries say when a Ticket's Takes came from its Workflow.

```json
{
	"workflows": {
		"hard-bug": { "prompt": "...", "takes": ["opus", "sonnet"] }
	}
}
```

A Workflow can also have `serve`, a command started in the background in the worktree before its Steps and stopped after them (it reads its port from the variables of `ports.env`, so `ports` is required); `allowedCommands` and `allowedTools`, which its Steps may use besides the usual ones; and `localNetwork`, which lets its Steps reach localhost and nothing else. The fixed deny rules (committing, pushing, switching branches, the outside network, `gh`) cannot be loosened by any of these.

A Workflow with `serve` can also have `capture`, for **Evidence**: screenshots of the running app that the Review reads and the draft pull request shows. Nightjar takes them itself, outside the sandbox, in the machine's own Chrome or Chromium run headless: `CHROME_PATH` names it, else Nightjar looks on the PATH for `google-chrome`, `google-chrome-stable`, `chromium`, `chromium-browser` and `microsoft-edge`, then in Chrome's usual place on macOS; `nightjar doctor` warns, for each Workflow with `capture`, when it finds none. Each page opens at `http://127.0.0.1:<the serve port><path>`, never at a URL from elsewhere, and gets at most 30 seconds. Evidence is advisory, as a Step is: a screenshot not taken is listed with its reason. A Workflow with `capture` and no `serve`, or with `output: "note"`, is refused when `factory.json` loads.

```json
"capture": {
	"paths": ["/", "/settings"],
	"viewports": [{ "name": "desktop", "width": 1280, "height": 800 }],
	"changed": ["src/ui/**", "src/**/*.css"]
}
```

| Key | What it does |
| --- | --- |
| `capture` | Takes the screenshots; needs `serve`. `{}` takes the defaults below. |
| `capture.paths` | Paths on the served app to capture on every build, each starting with one `/` and holding no whitespace. Each Ticket's Session may name more. `[]` when left out. |
| `capture.viewports` | The screen sizes each page is captured at, each a `name` (lowercase letters, digits and `-`) and a `width` and `height` from 200 to 4000. Left out: `desktop` (1280×800) and `phone` (390×844). |
| `capture.changed` | Globs relative to the repo's root naming the files of the app's UI, such as `["src/ui/**", "src/**/*.css"]`: Nightjar captures only when the Feature's branch changes one. Left out, every build captures; an empty list is refused. |

With `capture`, each Ticket's build Session is told that Nightjar screenshots the served app after every Ticket is built, and may answer with `pages`: at most 5 paths on that app, each with the acceptance criterion it shows (a path is at most 200 characters, a criterion at most 300). A path that breaks the `capture.paths` rule, such as a full URL, `//host` or one with whitespace, is dropped, so every page opens under `http://127.0.0.1:<the serve port>`. Nightjar keeps each page as a `Factory-Page: <path> <criterion>` trailer on that Ticket's commit, so a later run on the branch still has them.

The capture runs once per build, after the Steps that run after all Tickets and before the Review, and only on a complete Feature: every Ticket built, the check green and the run not paused. It opens the `capture.paths` first, then the pages the Sessions named, in Build order, each path once (the first Ticket to name it keeps it), at most 12 pages in all. Nightjar starts `serve` on the first reserved port, takes each page at each viewport into `.factory/evidence/` in the Feature's worktree (never committed), and stops `serve` after the last screenshot. The draft pull request gets an `## Evidence` section with a line per page, naming the Ticket and the criterion when a Session named it, and, under it, a line per viewport: the screenshot, or `not taken:` and why, such as no browser found, a `serve` that failed, or a page that took more than 30 seconds. On GitHub each screenshot is shown as an image, `![<page> at <viewport>](<link>)`: once the Feature's branch is pushed, Nightjar pushes the screenshots as one commit with no parent, holding only them, to a branch of their own, `factory-evidence/<the branch's name after factory/>`, force-pushed on each build and never merged, and links each image by that commit (ADR 0025). Its branch, index and working tree are never touched, and `factory-evidence/` is outside `factory/`, so no listing of Nightjar's branches or drafts reads it as a Feature's. On Azure Repos each screenshot is shown the same way, but no ref is pushed: Nightjar uploads each PNG as an attachment of the Feature's pull request and links the address Azure Repos gives it. A draft this build opens gets them once it is open, and its body is rewritten to show them. When that push or an upload fails, each screenshot's line names its file with `taken but not attached:` and why, and the build goes on as it would without it. A Code host module that cannot attach images names each screenshot by its file. When pages were left out over 12, the section says how many. When `capture.changed` matches no file the branch changes, nothing is served or taken, the draft has no Evidence section, and the terminal and the Logbook say which globs nothing matched. The Logbook's `capture` entry counts the screenshots taken and not taken.

When at least one screenshot was taken, the Review's Spec axis gets them: its prompt lists each file in `.factory/evidence/` with its page, its viewport and the criterion it shows, and the pages not taken. The axis Reads each image and checks it against its criterion and the Feature's acceptance criteria; a criterion a screenshot plainly contradicts is an issue with the image as its file, while a blank page, an error page or a login wall counts as a failed capture, not an issue, and a page not taken is never held against the Feature. The Standards axis never gets them, nor does the Review after a Review round or a Feedback round, which may run on changed code.

Every Session runs its commands in Claude Code's sandbox with no network (see [Limits](#limits)); `localNetwork` opens localhost to a Step, and nothing else. What it holds depends on the machine:

| Machine | What `localNetwork` does |
| --- | --- |
| macOS | Commands reach localhost, including the `serve` Nightjar started, and nothing else. The design-review example above has been shown to work here. |
| Linux, WSL2 | A sandboxed command has its own private loopback, so a direct connection to `127.0.0.1:$APP_PORT` may not reach `serve`; only HTTP clients that honour the sandbox's proxy variables may. This has not yet been checked for `curl`, Playwright or a raw TCP client, and `nightjar doctor` warns about it. |
| WSL1, native Windows | Claude Code cannot sandbox here, so Nightjar builds nothing. |

Steps share one notes folder, `.factory/notes/` in the worktree, which is never committed. Nightjar passes nothing else from one Step to the next, so a Step that needs what an earlier one found reads it there.

What a Step changes goes through the check command and its fix rounds, then is committed on its own, with a message naming the Workflow and the Step. Steps count against the daily spend limit and show in the cost of the pull request. A Step that hits its budget or time limit, cannot get the check green, answers in a shape not known, or reports itself blocked has its changes thrown away; the later Steps still run, and the pull request opens with that Step listed as not done. A Step the branch already holds is not run again when a later run goes on.

`nightjar doctor` looks up each `/skill` a Step's prompt names among the skills a headless Claude session loads. A skill that is missing is an error for that Workflow only: a Feature that picks it stops with a comment, and the others build as usual. (A word like `/tmp/notes` is a path, not a skill; a bare `/word` in a prompt is read as one.)

### A scan that must pass

A Step cannot stop a Feature. A Step that fails or reports itself blocked is listed as not done, and the draft pull request still opens. So a security or policy scan that must hold a Feature does not belong in a Step.

Put it in the [`check` command](#factory-check) instead, after the tests:

```json
{
	"check": "npm test && npm audit --audit-level=high"
}
```

A finding then fails the check like a failing test does. The usual fix rounds work on it, and a check that stays red after them stops the run: the Tickets after it wait, the draft pull request opens, and the Feature gets the needs info Signal with a comment naming the Ticket after which the check fails, why the fix rounds stopped, and what failed: the check command, the branch, the failing tests and the end of the output, so you can run it yourself, push a fix to the branch and give the Go again. A Step's changes go through the same check, so a Step cannot bring in a finding either.

Nightjar runs the check itself, not as the Coding agent, so the agent's deny rules do not hold it: a scanner there may reach the network to fetch its rules or advisories, which the agent's own commands may not.

A Step whose prompt runs a review skill, such as a security review, is advisory. The pull request's Workflow section lists it as done or not done and, with an `until`, what is left; a person reads that, and the Feature is not held.

## Onboard a repo and its existing issues

Nightjar ignores every issue until a person promotes it. A Feature is built only when it is assigned to you and carries the Go; a Ticket only when it carries the ready Signal. Issues that were there before Nightjar, and issues an agent filed without knowing Nightjar, are never built by accident.

To start on a repo:

1. Run `nightjar init`, then commit `factory.json` and a `.gitignore` that lists `.factory/` ([Set up](#set-up-nightjar-init)).
2. Run `nightjar doctor` and fix each `FAIL`.
3. Pick the few issues worth automating. Leave the rest alone.
4. Turn each pick into a Feature with Tickets that meet the [Ticket contract](#the-ticket-contract). An old issue rarely does: it has no acceptance criteria and no blocking links. Write it as a Feature file, link the old issue from the spec, and make it with `nightjar create --dry-run FILE`, then `nightjar create FILE` ([Write a Feature](#write-a-feature)). The `/nightjar:feature` skill can start from the old issue's references: it reads each issue and its comments, writes `Replaces <reference>.` into the spec, and after `nightjar create` offers to comment on the old issue and close it as not planned. Close the old issue once the Feature carries its work.
5. Run `nightjar doctor FEATURE` before the Go. It prints each open Ticket as `ok` or with what it lacks (an `Acceptance criteria` checklist, a value on each `Model` and `Effort` line), changes nothing on the Tracker, and exits 1 when any Ticket fails. It also says what sits across the Tickets: an open blocker outside the Feature, a blocking loop, an open Ticket without the ready Signal, no open Ticket, a `**Workflow:**` line no Workflow answers to. Link the blockers and put the ready Signal on each Ticket yourself.
6. Assign the Feature to yourself and add the Go ([Give the Go](#give-the-go)).

Never let an agent that does not know Nightjar add the Signal labels. If an agent files issues in this repo, have it write a Feature file and run `nightjar create` instead, or install the `nightjar` plugin for it to use `/nightjar:feature` ([Write a Feature](#write-a-feature)).

## See your Features in a GitHub Project

The issues list is flat: a Feature and its Tickets look the same. A GitHub Project (v2) shows the hierarchy. Create one from your profile or organization, link it to the repo, and add the repo's issues. Then make three table views:

| View             | Filter                                 | Setup                                                                                  |
| ---------------- | -------------------------------------- | -------------------------------------------------------------------------------------- |
| Features         | `no:parent-issue`                      | Show **Sub-issues progress** and **Labels**. A Feature's arrow opens its Tickets.      |
| Tickets          | none                                   | Group by **Parent issue**: each Feature heads its Tickets, with a progress bar.        |
| Waiting on you   | `label:needs-info,ready-for-human`     | Empty while nothing waits. These are the issues that need a person.                    |

Show a column with the **+** at the right of the headers. A view change is saved only after **View → Save changes**.

A Board's columns come from a single-select field such as Status, never from labels, and the Signals are labels. So Nightjar does not feed a Board; use `nightjar ui` for that. Which labels a Feature and its Tickets carry at each point of a build is in [Signals through a build](docs/ticket-contract.md#signals-through-a-build): a built Ticket, for one, keeps `ready-for-agent` until its pull request merges, and the Ticket being built carries `agent-working` while its Session runs.

Since June 2026, repository **saved views** (the Issues sidebar) keep a filter shared with everyone who has triage access. They are plain queries and show a flat list. Use them for the Signal filters, for example Queued: `is:open label:factory-go -label:agent-working`; the Project is what shows the hierarchy.

## Write a Feature

What a Ticket must hold (acceptance criteria, blocking links, optional Model and Effort lines) is the [Ticket contract](docs/ticket-contract.md). Write a Feature and its Tickets by hand on the Tracker, as in [Give the Go](#give-the-go), or as one Markdown file in the contract's shape and let Nightjar make them through the configured Tracker:

```bash
nightjar create --dry-run plans/escape.md   # says what it would make
nightjar create plans/escape.md
```

`nightjar create` makes the Feature with no Signal and each Ticket ready, linked to its blockers. It works with GitHub Issues, with Azure DevOps Boards once `tracker.ticketType` is set, and with a Tracker module that makes Features ([docs/custom-adapters.md](docs/custom-adapters.md)).

**Which repo a Feature builds in.** A Feature may name the one repo it builds in with a `**Repo:**` line in its body, on a line of its own, in any case, with or without the bold:

```markdown
**Repo:** contoso/Fabrikam/fabrikam-app
```

The name is the repo as its Code host spells it: `owner/name` on GitHub, `organization/project/repo` on Azure Repos. The whole name, or its last parts (`project/repo`, or the repo's name alone), counts. A run builds a Feature whose line names its repo, and one with no line, as it always did. A run **skips** a Feature whose line names another repo: it says why (`skipped #12 …: its **Repo:** line names …, and this run builds in …`) and writes the reason to the Feature's Logbook, once for each run. The Feature keeps its Go and its Signals, and nothing is pushed or commented, so a run in that repo can build it. `nightjar build 12` refuses such a Feature the same way, and `nightjar doctor` lists it as `would skip`. A line that names no repo marks the Feature as needing info, as a bad `**Base:**` line does. `nightjar doctor 12` says which repo Feature #12 names, or that it names none. A Code host module that names no repo skips nothing.

**One run, many repos (Azure Repos).** On Azure Repos, one run builds in every repo of its project, so a person who works across many repos keeps one clone and one `nightjar --watch` open, not one per repo. The repo the run is started in is its **Home repo**: the run takes its Tracker, person, Signal names, `featureType` and trusted logins from the Home repo's `factory.json`.

- A Feature whose `**Repo:**` line names another repo of the project (`other-app`, `Fabrikam/other-app` or `contoso/Fabrikam/other-app`) is built there. The first time, the run clones that repo into `~/.nightjar/repos/contoso/Fabrikam/other-app`, from the Home repo's `origin` with the repo's name swapped in, so the same git login reaches it. Before each Feature it fetches the repo's default branch again. It cuts the Feature's branch in a worktree of that clone, runs that repo's own `setup` and check, and opens the draft pull request on that repo. `nightjar doctor` lists such a Feature as `would build #12 … in contoso/Fabrikam/other-app`.
- That repo's own committed `factory.json` gives its check, `setup`, Workflows, Model defaults, `gate`, the Pull-check, Conflict fix and Publish settings, and the `codeHost.trustedChecks` whose failed statuses on its pull requests reach a Session. A repo with no committed `factory.json` is not built: the Feature gets needs info and a comment saying why, and no Ticket is started. The same happens, with a comment naming the setting, when that `factory.json` names another Tracker, organization, project, `featureType` or Signal names than the Home repo's, another `trusted` list (compared without regard to case or order; one left out differs from any list), or a Code host repo other than itself.
- Once the run builds in more than one repo, it **skips** a Feature with no `**Repo:**` line and says why, as it never guesses which repo is meant. A run that has only ever built in its Home repo builds such a Feature there, as before. A line naming a repo of another project or organization is skipped as before.
- One `dailyUsd` holds across every repo: a Session starts only when the day's spend in all of them, plus the caps of the Sessions running in the other Slots, plus its own cap, fits under it. A pause (the day's limit, or the plan's usage limit) stops every Slot, whichever repo it came from. The Slots take Features from any repo, and a Feature is never in two Slots.
- Each repo keeps its own `.factory/`: the ledger, the Logbooks and `status.json` of a fetched repo sit in its clone. The Queue and Waiting on you stay in the Home repo's. The run records each repo it builds in, the Home repo included, in `~/.nightjar/repos.json`; a client lists them with `readRepos()` from `@nonameolsson/nightjar/run` and reads each with `readRun(root)`. `nightjar ui` and the terminal's live block still show the Home repo alone.
- With Pull checks, Conflict fix, Publish or Feedback rounds on, the run looks at the drafts of every repo it has fetched, each as its own `factory.json` sets them.

**One change for many repos: a Sweep (Azure DevOps Boards).** A Feature builds in exactly one repo, so the same change for fifty repos is fifty Features. Write it once as a **Sweep** and let Nightjar make them ([ADR 0023](docs/adr/0023-a-sweep-is-one-feature-per-repo.md)). A Sweep is a work item of the type one level above `featureType` on the project's backlog (an Epic over Features), with the spec in its body, a `**Repos:**` line listing the repos, and the Tickets every repo gets as its children:

```markdown
Replace the print calls with the logger.

**Repos:** fabrikam-app, other-app, contoso/Fabrikam/third-app
```

The repos are separated by commas or spaces and named as a `**Repo:**` line names one. Then:

```bash
nightjar sweep 40          # makes the Features, which carry no Signal: read them first
nightjar sweep 40 --go     # also assigns each new Feature to you and gives it the Go
```

- For each listed repo that has no Feature under the Sweep, `nightjar sweep` makes one Feature under it, titled `<Sweep title>: <repo>`. Its body is a `**Repo:**` line and the Sweep's spec (without the `**Repos:**` line). It gets its own copies of the Sweep's open Tickets in their Build order, with their blocking links, `**Model:**` and `**Effort:**` lines and ready Signal. A Ticket closed on the Sweep is not copied.
- Without `--go` no Feature gets a Signal or an assignee. With `--go`, each Feature is made whole first, then assigned to you (the `assignee` of `config.json`, else the signed-in person) and given the Go, in your name; it refuses before it makes anything when the Tracker does not trust you (`trusted`).
- Run it again after you add a repo to the line and it makes only that repo's Feature. It **never edits** a Feature that exists, open or closed, so one that is mid-build, has answers or has a draft is never overwritten, and a change to the Sweep's spec does not reach the Features already made: edit them, or delete them and run the command again. A repo you take off the line keeps its Feature, and the command says so.
- From then on each Feature is an ordinary one, with its own Go, Signals, Status note and draft pull request, built by a run in its repo or by one run that builds in many ([above](#write-a-feature)). The Sweep itself is never built: a run does not look for it (it is not of `featureType`), and `nightjar <sweep id>` refuses it, as does a build of any Feature whose body has a `**Repos:**` line.
- An item that is not of the type one level above `featureType`, or that has no `**Repos:**` line, or no open Ticket, is refused with the reason, and nothing is made. If the Tracker fails part way, the command says what it made and exits 1; nothing is undone, and the Feature that failed stands as it is, so finish or delete it before you run the command again.
- GitHub refuses `nightjar sweep` with a reason: its issues have no level above them. A Tracker module makes Sweeps with `sweep` and `createFeatureUnder` ([docs/custom-adapters.md](docs/custom-adapters.md)).

This repo is a Claude Code plugin marketplace. Its `nightjar` plugin holds three skills. `/nightjar:feature` writes that file from an idea agreed in the conversation and runs `nightjar create`; it needs no other skill. `/nightjar:setup` walks first use in Claude Code by driving `nightjar init`, `create`, `doctor` and `--once`, and never gives the Go itself. `/nightjar:diagnose 42` finds why Feature 42 is stuck: on the machine that builds it runs `nightjar diagnose 42` and reads the [Case file](#diagnose-a-stuck-feature-nightjar-diagnose) by its sections, and in a cloud session, which cannot reach that machine, it asks you to run `nightjar diagnose 42 --out case-file.md` and paste the file. It answers with the cause, the section that shows it, the fix, and the Signals to hand the Feature back with. Install them from inside Claude Code:

```
/plugin marketplace add nonameolsson/nightjar
/plugin install nightjar@nightjar
```

To load it from the installed package instead, without the marketplace: `claude --plugin-dir "$(npm root -g)/@nonameolsson/nightjar/plugin/nightjar"`. With Nightjar as a dev dependency, the package is at `node_modules/@nonameolsson/nightjar` instead, here and below.

Without the plugin, `nightjar init --skills` copies the three skills into the repo's `.claude/skills`, as `nightjar-feature`, `nightjar-setup` and `nightjar-diagnose`. It asks nothing, writes no `factory.json`, and keeps a skill that is there already:

```bash
nightjar init --skills
```

A person at a terminal need not find that flag: when `nightjar init` sets up a new repo, its tour asks once, before the first Feature, whether to copy the same three skills, and keeps a skill that is there already. Answer no and `.claude/skills` is left as it is. `--yes`, piped answers, `--no-tour` and `--dry-run` do not ask and copy nothing, and neither does a run that keeps an existing `factory.json`; at a terminal, `--dry-run` says the tour would offer them.

## Make Features from Sources

Some work starts outside a person's head: an alert, a message from a script or from a tool such as Zapier or n8n. A **Source** makes a Feature from such an event with nobody writing it, from a template. Sources live under `sources` in `factory.json`:

```json
"sources": {
	"alerts": {
		"type": "webhook",
		"template": ".nightjar/alerts.md",
		"key": "data.alert.id",
		"secretEnv": "ALERTS_HOOK_SECRET",
		"maxPerDay": 3
	}
}
```

| Field       | What it does |
| ----------- | ------------ |
| `type`      | `webhook` takes a signed webhook of the [Standard Webhooks](https://www.standardwebhooks.com/) scheme; `sentry` takes a Sentry alert (set up below); `schedule` fires from a `cron` time; `botPulls` reads a dependency bot's red pull requests at a `cron` time (set up below). |
| `cron`      | A schedule's time, required for a `schedule` and a `botPulls` Source and refused on anything else: five fields (minute, hour, day of month, month, day of week; numbers, ranges `1-5`, lists `1,15`, steps `*/15`), or `@daily` (midnight) or `@weekly` (Sunday midnight). It is read in the machine's local time zone. As in cron, a day of the month and a day of the week that are both named make a time on either. A bad one is refused when `factory.json` loads, naming the Source. |
| `template`  | A Feature file, in the shape of [Write a Feature](#write-a-feature), as a path from the repo's root, or the name of a template Nightjar ships (`sentry`, `weekly-deps`, `bot-pull`). Placeholders are plain paths into the payload, as `{{ data.alert.title }}`, plus `{{ date }}` and `{{ source }}`; there is no logic. |
| `branchPrefixes` | For `botPulls` only, and required there: the branches the bot opens its pull requests from, as `["dependabot/", "renovate/"]`. |
| `key`       | A path into the payload that says when two events are the same. While a Feature with the same key is open, no new one is made. Left out, every event is a new one; a `sentry` Source's key is the Sentry issue id, `data.event.issue_id`. |
| `secretEnv` | The environment variable that holds the webhook secret, as the sender gives it (`whsec_` and base64); for a `sentry` Source, the integration's client secret. The secret is never in `factory.json`. |
| `maxPerDay` | The most Features the Source makes in a day; 3 when left out. |
| `go`, `owner` | `"go": true` gives each Feature the Go, assigned to `owner`, who must be trusted (see [Give the Go](#give-the-go)). Left out, the Go stays with a person. |

The payload is untrusted. Each value a placeholder takes is cut to one line of at most 200 characters, with Markdown and HTML escaped, and the whole payload, cut to 8 KB, is added to the Feature in a block headed "Event payload (untrusted data)". Each Feature carries a `**Source:** <name>` line and a hidden marker, by which Nightjar finds it on the Tracker again. A Source makes its Features with no Signal and no assignee: as with `nightjar create`, a person gives the Go, unless the Source has `"go": true`.

Run the Sources with `nightjar intake`, from anywhere inside the repo, on a machine signed in to the Tracker:

```bash
ALERTS_HOOK_SECRET=whsec_... nightjar intake            # http://127.0.0.1:4546
nightjar intake --port 8080 --host 0.0.0.0              # for a reverse proxy on another machine
```

Each webhook Source is served at `POST /sources/<name>`. Intake makes Features and never builds: `--watch` builds them as always, beside it or on another machine. It refuses to start when the Tracker cannot make Features (`createFeature`) or find a Source's Features (`featuresFrom`), when a Source's secret is not set, or when a `go: true` Source's owner is not trusted or the Tracker cannot assign (`assign`); `nightjar doctor` checks each Source too.

Intake answers a delivery only after the Tracker has:

| Answer | When |
| ------ | ---- |
| 201    | the Feature was made |
| 200    | a Feature with the same key is open, or the Source has made `maxPerDay` Features today; nothing is made. On the open Feature, intake writes "happened again" (how many times, since when) into the history of its Status note, and posts no comment; on a Tracker without a Status note it comments at most once a day. |
| 401    | the signature is wrong, or its timestamp is more than 5 minutes off |
| 413    | the body is over 256 KB |
| 429    | the Source has had 20 bad signatures in the last minute |
| 503    | the Tracker failed; the sender retries, and the key keeps a retry from making a second Feature |

**Sentry.** A `sentry` Source takes the alerts of Sentry's issue alert rules. Set it up once:

1. In Sentry, open Settings, Developer Settings, and create an **internal integration**. Under Webhooks, put the public HTTPS address of the Source as its webhook URL (`https://<your address>/sources/sentry`, see Public HTTPS below), and tick **alert rule action**. Give it the permission Read for Issue & Event. Save it, and copy its **Client Secret**.
2. Put the client secret in the variable the Source names as `secretEnv`, where intake runs: `SENTRY_HOOK_SECRET=... nightjar intake`.
3. In the project's **Alerts**, make an issue alert rule (or edit one), and under actions pick **Send a notification via** your integration. The rule decides which errors reach Nightjar: filter by environment, level or frequency there, as Nightjar takes every alert the rule sends.

```json
"sources": {
	"sentry": { "type": "sentry", "template": "sentry", "secretEnv": "SENTRY_HOOK_SECRET" }
}
```

Intake checks `Sentry-Hook-Signature`, the HMAC SHA-256 of the raw body with the client secret, and answers 401 when it is wrong. It takes `event_alert` deliveries only (the `triggered` alert): a delivery of any other `Sentry-Hook-Resource` that Sentry sends to the same URL gets 200 and makes nothing. The key is the Sentry issue id, so while the Feature of an issue is open, a new alert for it makes no second Feature and only says "happened again" in the Feature's Status note (a comment, at most once a day, on a Tracker without one). The shipped `sentry` template fills the Feature from the alert (`data.event.title`, `culprit`, `level`, `web_url` and `data.triggered_rule`) with one Ticket: reproduce the error in a spec, then fix it so the spec passes.

**Shipped templates.** Name one in a Source's `template`. `sentry` is the one above. `weekly-deps` has one Ticket, to update the dependencies the repo's check command still passes with, and goes with a schedule:

```json
"weekly-deps": { "type": "schedule", "cron": "0 6 * * 1", "template": "weekly-deps" }
```

**Schedules.** Intake fires each `schedule` Source at its due time, through the same path as a webhook, from the template with no payload. The Source's name is its key, so a schedule whose last Feature is still open makes nothing, and says nothing on it. `maxPerDay` holds as for a webhook. Times that pass while intake is down are not made up, and a machine that sleeps through several makes one Feature when it wakes, not one for each. Only `nightjar intake` fires schedules, never `--watch`. A schedule needs no secret, so intake with schedules only starts and serves nothing. `nightjar doctor` prints each schedule's next due time, and intake prints it as it starts.

**Red dependency-bot pull requests.** A dependency bot (Dependabot, Renovate) finds new versions and opens a pull request for each; when its check goes red, a `botPulls` Source has Nightjar fix the code on top of it. The bot keeps the network; Nightjar only repairs what the bump broke.

```json
"deps": {
	"type": "botPulls",
	"branchPrefixes": ["dependabot/", "renovate/"],
	"cron": "*/30 * * * *",
	"template": "bot-pull"
}
```

At each due time intake asks the Code host for the open pull requests of the repo's own branches under the prefixes. It makes one Feature, with one Ticket, for each whose Pull checks finished red and that has no open Feature of its own: the pull request's id is the key. A pull request under no prefix, from a fork, still running or green makes nothing, and so does one whose failed checks never started (no job, no step and no log, as when the runners were down). Polling again while its Feature is open makes nothing and says nothing. `maxPerDay`, `go` and `owner` hold as for any Source.

The Feature carries a `**Base:**` line naming the bot's branch, and a hidden mark naming its pull request. The build cuts the Feature's branch from the bot's branch, not from `main`, so `setup` (as `npm ci`) installs the new versions before the Coding agent fixes the code offline. Nightjar opens its own draft pull request against `main`, holding the bot's commits and the fix, and never pushes to the bot's branch, so the bot's own rebases go on. When the draft opens, Nightjar comments on the bot's pull request with a link to it. A person merges Nightjar's draft and closes the bot's; Nightjar closes nothing. Its draft holds a commit with no `Factory-` trailer, the bot's, so it is never published by Nightjar.

The shipped `bot-pull` template fills the Feature from the bot's title, its branch and its link, and the payload holds those and the failed checks with the end of their logs. The bot's description and release notes stay out: they are outside text. Its one Ticket says to make the check pass on the new versions, never to move a dependency back or pin it, and to say so in the pull request when the bump cannot pass with a small change. A `botPulls` Source needs no secret. Intake refuses to start it on a Code host without `botPulls` (both built-in ones have it; see [docs/custom-adapters.md](docs/custom-adapters.md)), and `nightjar doctor` lists its prefixes and its next read.

The open Features and the day's count are read from the Tracker, so two intakes on two machines share them. Each delivery is logged to `.factory/intake.log` with the Source, the delivery id, the answer and the Feature, never with the payload.

**Public HTTPS.** Intake listens on 127.0.0.1 and speaks plain HTTP. A sender on the internet needs a public HTTPS address: put a tunnel (such as Cloudflare Tunnel or ngrok) or a reverse proxy (such as Caddy or nginx) in front of it, pointed at `http://127.0.0.1:4546`. Use `--host` only when the proxy runs on another machine, and never expose the port without TLS in front of it.

**Deliveries while intake is down are lost**, unless the sender retries them. Run intake on a machine that stays on, under a service manager such as systemd or launchd, and pick a sender that retries a failed delivery.

## The Ticket contract

Every Ticket holds acceptance criteria (a checklist under an `Acceptance criteria` heading), optional blocking links to the Tickets that must be done first, and optional `**Model:**` and `**Effort:**` lines. A hard Ticket may carry a `**Takes:**` line (`**Takes:** 3`, or `**Takes:** opus, sonnet`): Nightjar builds it that many times from the same commit, one Take after another, keeps each on a side branch `<branch>-take-<ticket>-<k>`, and makes the best green Take the Ticket's commit. One green Take wins alone; among several, a read-only judge Session, on the review's `model`, `effort` and cap, reads each green Take's diff against the Ticket and names the winner with its reason, never told which model built a Take (a model favours its own output, and the judge may run on the same one), and given the Ticket without its `**Model:**` and `**Takes:**` lines. `**Takes:** 1` is one build. A Workflow may give its Tickets Takes too: see [Workflows](#workflows). A judge that fails, reaches its cap or answers out of shape leaves the pick to the fewest fix rounds, then the fewest changed lines, then the earliest. The draft's `## Takes` section lists each Take with its model and why the winner won, and says when a Ticket's Takes came from its Workflow; the judge's ledger line (`judge`) counts under the Tickets. The full contract, which holds on any Tracker, is in [docs/ticket-contract.md](docs/ticket-contract.md); the package ships it.

## Give the Go

Nightjar builds a Feature that is **assigned to you** and carries the **Go** Signal (the label `factory-go` by default). Nothing else starts a build. A person gives the Go, with one exception: a [Source](#make-features-from-sources) with `"go": true`, below.

1. Write the Feature as an issue, with its spec in the body.
2. Add its Tickets as **sub-issues**. Each Ticket holds its acceptance criteria in the body.
3. Mark the dependencies between Tickets with GitHub's **blocked by** links. Tickets are built in that order, then in the Feature's own child order. A Ticket is built only when the Signal ready (`ready-for-agent` by default) is on it and everything blocking it is closed or already built on the branch. Only a Ticket's links are read: a **blocked by** link on the Feature itself holds nothing back (a Lone issue's does, as it is its own Ticket). When a Feature needs another Feature's work, put the link on the Ticket that needs it.
4. Optionally, give a Ticket its own model and effort, in lines in the body:

   ```
   **Model:** opus
   **Effort:** high
   ```

   A Ticket without them uses the defaults from `factory.json`.
5. Assign the Feature to yourself and add the Go label.

**A lone issue.** A piece of work that is one Ticket needs no parent. An issue that is assigned to you, carries the Go and has **no sub-issues, open or closed** is built as a Feature of one Ticket. Its body is both the spec and the Ticket: put the acceptance criteria in it, and optional `**Model:**`, `**Effort:**` and `**Workflow:**` lines. `nightjar <id>`, `--once`, `--watch` and `doctor` find it with no new flag. It gets one branch, one commit and one draft pull request that says `Closes #<id>`. The Go alone is enough; a ready Signal on it changes nothing. It waits until every issue blocking it is closed, and the run names each open blocker. An issue that is a sub-issue of a Feature is never built alone: `nightjar <id>` refuses it and names the parent, and `--once` and `--watch` skip it. An issue whose sub-issues are all closed stays a Feature and builds nothing. A sub-issue that was **removed** rather than closed leaves no trace on GitHub, so Nightjar cannot tell its parent from a lone issue and will build the parent's own body. Close sub-issues; do not remove them. A lone issue is a GitHub feature of Nightjar for now: on Azure DevOps Boards a work item with no children builds nothing, as before.

On Azure DevOps Boards the same steps read:

1. Write the Feature as a work item of the type `featureType` names, with its spec in the Description.
2. Add its Tickets as **child** work items. The Build order is: Predecessor links first (step 3), then backlog rank (the Stack Rank or Backlog Priority your process keeps), then, for the children nobody has ranked, the order they were linked to the Feature.
3. Mark the dependencies with **Predecessor** and **Successor** links: a Ticket waits for its Predecessors.
4. The `**Model:**` and `**Effort:**` lines work in the Markdown and the HTML editor alike.
5. Assign the Feature to yourself and add the Go tag. Signals are tags, which appear on first use, so there is nothing to create first.

A work item counts as closed once Azure DevOps has stamped its Closed Date, which it does when the item reaches a closed state of your process; Nightjar reads that date and never the state ([ADR 0002](docs/adr/0002-signals-are-labels-or-tags-never-states.md)). A known limit follows: a **Removed** work item has no Closed Date, so Nightjar counts it as open. A removed Ticket that still carries the ready Signal is built, and one that blocks others keeps them waiting. Take the ready Signal off a Ticket before you remove it, and the Predecessor links from it.

**A standing Go from a Source.** A Source with `"go": true` and an `owner` gives each Feature it makes the Go: intake assigns the Feature to the owner, then adds the Go, and the owner's `--watch` builds it. This is the one place Nightjar gives a Feature the Go no person gave; the only other is a [Retry](#limits), which puts back the Go a person gave after a passing fault. Whoever commits such a Source to `factory.json` gives a standing Go, ahead of time, to every Feature it makes ([ADR 0003](docs/adr/0003-a-source-may-give-a-standing-go.md)). It is bounded by the Source's `maxPerDay`, the [limits](#limits) of each Ticket, and the owner's own `dailyUsd`.

```json
"weekly-deps": { "type": "schedule", "cron": "0 6 * * 1", "template": "weekly-deps", "go": true, "owner": "ann" }
```

The owner must be trusted: on `factory.json`'s `trusted` list, or if there is no list, by the Tracker's own default, write access on GitHub or the project's Contributors group on Azure DevOps Boards. `nightjar intake` refuses to start, and `nightjar doctor` fails the Source, while the owner is not trusted, or while the Tracker has no `assign` (a [Tracker module](docs/custom-adapters.md) written before it). If assigning a Feature fails, intake still answers 201 and leaves the Feature with no Signal, for a person to give the Go.

While it works, Nightjar puts the working Signal (`agent-working`) on the Feature, and on the Ticket it is building, from just before that Ticket's Session starts until the Ticket is built (committed, with its `afterEachTicket` Steps done), handed back, or the run pauses or is stopped. When it cannot build a Ticket it takes the ready Signal off, puts on needs info (`needs-info`) or needs a person (`ready-for-human`), and comments with why. Answer by commenting on the Ticket, put the ready Signal back on it, and give the Go again: the next run continues on the same branch and pull request. Only Trusted comments reach the agent. Nightjar never closes a Ticket and never sets a tracker state.

Every hand-back records its **Cause**, why the Feature or Ticket waits, from a fixed list: Question to answer, Out of reach, Review not satisfied, Check failed, Pull checks red, Merge conflict, Changes requested, Note to read, Machine problem (setup, a git or signing error, a check that could not run), Passing fault (the network, a service that is down for a moment; on a build, only once its Retries ran out), Stranded, and Cause unknown. The build decides it where it hands back, never from the reason's text. The Status note names it under its headline (`**Cause**: Merge conflict`, with a hidden line that keeps its key), `status.json` keeps it on the `needs-info` and `failed` events, the Logbook on its `handed` and `fault` entries, and `nightjar ui` heads each Waiting on you card with its label and groups Today's Your move by it: one group for each Cause present, in the order of the list above with unknown last, each headed by the label and a count, with one row a Feature (its title, which opens the drawer with the whole reason and the Next step, the Cause's one-sentence move, and the card's action). A pull request that asks more of you than a review sits in the group of its Code host facts: Merge conflict, else Pull checks red, else Changes requested. A Feature handed back while its pull request is open (`needs-info` or `ready-for-human`, and the Code host says the pull request is open) stands in the Board's Pull request, not Waiting on you ([ADR 0039](docs/adr/0039-a-feature-handed-back-with-an-open-pull-request-stands-in-pull-request.md)): its card heads with its Cause and gives Open pull request then its own action, and Your move keeps it in its Cause's group. A hand-back from before Causes were reads as Cause unknown. A client says a Cause in the same words with `causeWords(cause)` from `@nonameolsson/nightjar/run`, which also exports `CAUSES` and `causeOf`.

## Run

From anywhere inside the repo:

```bash
nightjar doctor
```

| Command                | What it does                                                                                           |
| ---------------------- | ------------------------------------------------------------------------------------------------------ |
| `init`                 | Asks for the Tracker and Code host, writes `factory.json`, creates the Signal labels, checks the logins. See [Set up](#set-up-nightjar-init). |
| `doctor`               | Checks this machine and `factory.json`, lists the Features it would build, builds nothing. Start here, and run it any time something is wrong. `--dry-run` is its old name and still works. |
| `doctor FEATURE`       | Checks that Feature's open Tickets against the Ticket contract, with no machine check, and prints one line per Ticket: `ok` or each fault. Also reports faults across the Tickets (see [the Ticket contract](docs/ticket-contract.md)). Writes nothing to the Tracker; exits 1 when any fails. |
| `retro [--create]`     | Reads the sessions of the last 30 days that failed or were handed back, the Review's issues, the Preflight's questions and the Corrections on Nightjar's merged pull requests, and has one read-only session propose changes to the repo's guidance as a Feature file in `.factory/plans/`, recording what it found in `.factory/retros/`; `--create` makes it on the Tracker, with no Signal. See [Learn from failures](#learn-from-failures-nightjar-retro). |
| `survey [PATH] [--create]` | Measures the repo from git, and has one read-only session propose one refactor of code that is hard to change as a Feature file in `.factory/plans/`; `PATH` narrows it to a folder or file, and `--create` makes it on the Tracker, with no Signal. See [Find code that is hard to change](#find-code-that-is-hard-to-change-nightjar-survey). |
| `explore <id>`         | Investigates that issue now, building nothing: one sandboxed Session (at most $3 and 20 minutes, or `explore` in `factory.json`) in a worktree thrown away after it, which posts the cause as one comment. Any open issue will do, a Feature or not. It refuses an issue not assigned to you, without the explore Signal, or already carrying the working Signal. See [Find a bug's cause](#find-a-bugs-cause-nightjar-explore). |
| `--once`               | Builds the oldest Feature assigned to you with the Go, then exits.                                     |
| `--watch`              | Explores the issues assigned to you with the explore Signal, oldest first, then builds the Features assigned to you with the Go, oldest first, and looks again every 2 minutes, or `pollSeconds`, or at once when Give the Go is pressed on a Fleet row of `nightjar ui`. |
| `--poll SECONDS`       | With `--watch` only: looks again after this many seconds (at least 30); beats `pollSeconds`.           |
| `--parallel N`         | With `--watch` or `--once` only: holds N Slots (1 to 8); beats `parallel`. `doctor` shows the number. |
| `build <id>`           | Builds that Feature now, by its id on the Tracker (`nightjar build 42`, `#42`, or `nightjar build PROJ-123` from a Tracker module); `build --once` and `build --watch` say the same as `--once` and `--watch`. The bare `nightjar 42` still works. It refuses a Feature not assigned to you, without the Go, or already carrying the working Signal. |
| `--use-api-key`        | Lets the sessions bill `ANTHROPIC_API_KEY` instead of your Claude plan.                                |
| `--profile <name>`     | Runs the sessions as that Claude login: `~/.claude-NAME`, a path as the folder itself, or `default` for `~/.claude`. It drops `CLAUDE_CODE_OAUTH_TOKEN`, which would win over the folder, and does not read the Keychain for one, so a profile's login is renewed with `CLAUDE_CONFIG_DIR=<its folder> claude auth login`. `doctor` and every build name the account, organization, plan and config folder first. |
| `--model <model>`      | The model of every session, the review's included, over a Ticket's own line and `factory.json`.                               |
| `--effort <level>`     | The effort of every session, the review's included, over a Ticket's own line and `factory.json`.       |

Pick exactly one of `doctor`, `retro`, `survey`, `--once`, `--watch` or `build` with a Feature id. `--use-api-key`, `--profile`, `--model` and `--effort` combine with any of them; `--poll` only with `--watch`, and `--create` only with `retro` or `survey`. `nightjar create [--dry-run] FILE` makes a Feature from a file ([Write a Feature](#write-a-feature)), and `nightjar contract MODULE` checks an Adapter module. `nightjar ui [--port PORT] [--allow-host NAME]` serves a page about the repo's builds on 127.0.0.1 (default port 4545). It listens on 127.0.0.1 only, and answers only a request whose `Host` is that address or `localhost`; `--allow-host NAME` adds one lowercase DNS name (no scheme, port, wildcard or IP address) for a proxy that carries a private network to it, as `tailscale serve` does, and then also takes a write whose `Origin` is `https://NAME`. The page has no sign-in: whoever the proxy lets through can give the Go, so keep the name on a network only your own devices join ([Open the page on your phone](docs/guide/phone.md), ADR 0031). The page is a light list on warm paper greys that follows the machine's light or dark scheme. Building, spend and the Transcripts come from `.factory/`. The Queue, Waiting on you and the Shelf come from the Tracker `factory.json` names, read as a run reads it, for the person a run builds for, when the page opens and once a minute, so all three show while Nightjar is off. The Shelf is the person's open Features that carry no Signal yet, a stray ready aside, work they could give the Go: newest update first, at most 50, then "and N more in the Tracker" as a link. An item with no Tickets is marked as a Lone issue. A Tracker that cannot list a Shelf ([Custom adapters](docs/custom-adapters.md)) gets "Shelf is not available from this Tracker", and the rest of the page works. The page says when it last read them. When a read fails, it keeps the last lists and marks their age. A Feature's title on Waiting on you, the Queue or the Shelf opens its detail panel (Escape or Close shuts it), read from the Tracker as it opens: the spec, then its Tickets in Build order, each open or closed with its Signals, what blocks it, and its acceptance criteria folded until opened. A Lone issue's body is both its spec and its one Ticket. Tracker text shows as Markdown with its HTML stripped, so a body cannot run anything on the page; a failed read says why in the panel, with a link to the Feature on the Tracker. The page reads the Tracker and never assigns, comments or moves a Tracker state (ADR 0009, ADR 0002). Its one write is on the Fleet, which lists each Feature as one line on its repo's shelf, its Builds drawn as a run of marks and opened beneath it as a history (a reason a newer Build gave already reads "Same reason as the 3rd Build"); the buttons act on a Feature's latest Build. When the run builds in more than one repo, the sidebar lists them under **Repos**, the Home repo first and then the others by how many of their Features need you (a Build that Failed, was Handed back, or is Stuck or Costly), with that count beside Waiting on you's amber diamond; a repo the page cannot read shows the diamond and says why. A repo opens the Fleet with its Repo menu set to that repo (`/?repo=<name>#fleet`), which stays your choice as one made in the menu does; on a phone the repos are one menu. A Feature whose latest Build is Building offers **Stop**, which asks the run that holds its Slot to end it: the running Session ends, the Tickets already committed stay on the branch, the Session's uncommitted work is thrown away (kept on an attempt branch, as on Ctrl-C), the Slot takes the next Feature, and the Feature gets needs a person and loses agent-working, so it waits on you; its Logbook records the Stop, and the Build turns Stopped. A Stop that comes after the Build ended changes nothing and says so. A Feature's line also offers **Give the Go** (a Failed, Handed back or Stopped Build whose Feature has no Go and is not building), which clears needs info and needs a person and puts the Go on its Feature, and **Take over** (a Queued, Building, Failed or Draft opened Build), which takes the Go off and puts needs a person on it. Both are offered only on the Feature's latest Build, since they act on the Feature, and never on a Feature whose pull request has merged. Take over on a Draft opened Build keeps Nightjar from going on with the draft by itself, as a Feature that needs a person is left alone. Stop and Give the Go ask for a second press before they act; Take over acts on the first. Each is a Signal written in your name when you press its button, and the line says how it went, with the Tracker's reason when it refused (ADR 0021). A Session's page offers the same three buttons in its header, on the Session's Build, on the same terms: only where that Build is the Feature's latest, and each where the Feature's line would offer it; they post the same write, which checks each press again. The page refuses a write whose `Origin` or `Sec-Fetch-Site` header names another site. The **Measures** tab (`/#measures`) says how well the factory has worked over the last 7, 30 or 90 days, 30 until you pick another, each number beside the same number of days before it (an arrow and words such as "$1.10 less"; with no Session recorded before the period it says so). The period you pick is in the URL (`/#measures/7`, `/#measures/90`; `/#measures` alone is 30 days), so a reload keeps it and a period can be bookmarked; on the tab, the keys 7, 3 and 9 pick 7, 30 and 90 days, as the buttons do (not while you type in a field, nor with a modifier held). A figure that rests on fewer than three merges or drafts in this period or the one before, or whose merges are outnumbered by drafts not read from the Code host yet, gets no arrow and says why in words ("1 merge, too few to compare", "too soon to compare"): Merged pull requests rests on the drafts it is out of, Autonomy, the spend per merged pull request and the time to merge on the merges, the median cost per pull request and the time to one on the drafts. Lost or reworked keeps its arrows, since dollars over a whole window are no small sample, unless the days before spent nothing ("nothing spent the 30 days before"). Each window leads with what it lost or reworked: the dollars of every row of Lost or reworked below added up (each Session counted once), their share of the window's spend, how much of it is yours to fix, and under them the change from the days before, which compares the whole total, such as "$38.77 lost or reworked, 52% of the $73.88 spent; $24.50 of it yours to fix" over "▲ $22.81 more than the 30 days before (29% of spend then)". Yours to fix is all of it but what no change to the repo prevents: the Builds that were stopped (by you, a Pause, your push or the run's end) or failed on a Passing fault, and the Sessions tried again after one; the lead leaves that part out when there is none, says "none of it yours to fix" when it is all of it, and the row that holds it says it under its dollars ("$13.99 of it stopped or failed on a passing fault"). Straight under the lead, **Change first** names the one or two rows of Lost or reworked with the most dollars yours to fix (else the most frequent), a line each: its name, a link that opens its row, scrolls it into view and lights it for a moment, and those dollars ("$19.01 yours to fix" where the row holds more); a row spent wholly on Builds that were stopped or met a Passing fault is never one. What to change is said in the row, which ends on a link back to Change first. When the Code host could not be read, a line over the figures says so, marked with Waiting on you's amber diamond, and says what to do (`nightjar doctor`, and for GitHub `gh auth status`). Six figures follow (three where the Code host cannot say what merged), each name but Time to pull request opening its definition under it: **Merged pull requests**, of the drafts opened in the window; **Autonomy**, the share of merged pull requests whose commits are all Nightjar's (a commit is Nightjar's when its message carries a `Factory-` trailer, as every commit it makes does, so a merged pull request with even one commit a person added counts against it); **Median cost per pull request**, the median of what the Builds behind a pull request cost: the Build that opened the draft, then every Feedback round, Pull-check fix and Conflict fix after it, until the next build from the Go or the next Build that opens a draft (a Build that failed before the draft is a Build of its own, so its cost is left out); **Spend per merged pull request**, everything the window's Sessions cost, failed work included, divided by the pull requests that merged; **Time to pull request**, the median from the start of the build from the Go (the Build the Fleet calls a build) to its draft; and **Time to merge**, from a draft opening to its merge, the time it waited on your review: "median of 11 merges" from three merges up, and under three what the one merge took ("1 merge") or the average of two ("average of 2 merges"). A median time reads in whole minutes under an hour ("38 min"), hours and minutes under a day, then days and hours. A share that rounds to 0% without being nothing reads "<1%". Then **Lost or reworked**, the costliest first, each Session counted in one row only (the "How each Session is counted" fold under its heading says so): the Builds that failed, were handed back or were stopped (every Session of such a Build is counted there and nowhere else), then on the Builds that opened their draft the Fix and Quick rounds (the Fix rounds and Quick rounds that Where the money went splits), Review rounds, Feedback rounds, Pull-check fixes, Conflict fixes and Sessions that failed and were tried again, each with its dollars, its share of the window's spend and its change; then what cost no Session of its own: the tool calls the sandbox refused, by the call, flaky tests, by name, setup commands that failed, and pauses. **Open all**, beside its heading, opens every row, and reads **Close all** once they are all open. A kind that had something in the days before but nothing in this window gets no row: one line names them ("None this time: Flaky tests (1 before)"). Each row opens to the Features, Sessions, calls or tests behind it, linked to their Logbook and Session pages, each Feature named by its title where the page knows one (from `.factory/`, the Tracker or its pull request), and says what to change; the Builds that did not land are grouped by how and why they ended ("Failed: git commit failed: the index is locked, 2 Builds"), the costliest reason first, each with its Features under it, and a row with more than eight opens the rest in place ("and 4 more"): `allowedCommands` for the refused calls it can allow, with those commands ready to copy into its list, each call it cannot allow marked "stays denied: network" or "stays denied: git writes" (or "not a command"), `quickCheck` for red checks, or, once the repo has one (factory.json names it, or a Quick round ran in the window), the repo's guidance for what keeps failing the full check, the repo's guidance or the spec for what the Review or you keep asking for, `nightjar retro` for the Builds that did not land (it reads the last 30 days, whichever period is picked), a smaller Ticket, or a higher `limits.ticketUsd`, for a Session that reached its budget, fixing or quarantining a flaky test, and `dailyUsd` for Pauses on the Daily limit; a row with nothing to change, such as a Pause on a Rate limit, says so. **Where the money went** splits the spend by kind of work, every Session counted (each kind of rework, such as Review rounds, says how much of it was spent in Builds that did not land, such as "5 Sessions, $2.00 of it in Builds that did not land", which Lost or reworked counts with those Builds, so the two reconcile), and by model (with the share of input read from the cache), and draws each day's spend against the Daily limit, a day over it in amber with the run header's plus mark, the costliest day's dollars and the limit labelled on the chart and a date each day, week or fortnight under it (a screen reader gets a table of every day, each day over the limit saying so). **Flow** follows the Builds that began from the Go in the window, as its heading says: how many began, how many of them opened a draft and how many merged (a set apart from the figures', which count every draft opened in the window whenever its Build began), and how many were handed back, failed or stopped; under it, one line counts the window's Sessions by how they ended (done, failed, paused, stopped, questions or gave up, read from each ledger line's `end`, and for a line written before it had one, from the words of its outcome) with the median a Session ran. Under every period, set apart by a line, as it counts its own 30 days whichever period is picked, **Retros** measures each Retro whose Feature's pull request merged (the record's `feature`, the pull request its Logbook opened, and the merge time the Code host gave), newest merge first, each headed by its Feature's number and title, the Retro that made it and the day it merged: a small table compares the Builds started in the 30 days before the merge with those started after it, by the share of their Sessions that failed or handed work back, Fix and Quick rounds per Ticket, Review issues per Build on each axis (each issue once per Build), Review rounds per Build, and a person's commits (those with no `Factory-` trailer) per merged pull request, and a Change column says how each moved, with an arrow and words and no colour ("15 points lower", "0.1 fewer per Build", "the same"). A side of fewer than five Builds shows its counts alone ("2 of 9 Sessions", "3 fix rounds, 2 Tickets"), never a share or a rate, and its table draws no change ("too few Builds to compare"); the after side reads "12 days so far" until it has its 30 days. A Retro that proposed a Feature none is linked to is named under the tables as not measured, with the command that makes its Feature from its file (`nightjar create .factory/plans/retro-<date>.md`) ready to copy, and a note that a Feature already made without its file cannot be linked; with no Retro's Feature merged, the section says so. The advice to run `nightjar retro` in Lost or reworked links to it. The Overview keeps one line of the last 30 days under its Last seven days counts (Lost or reworked with its share of that month's spend, "$38.77, 52% of $73.88", Merged pull requests, Autonomy, both costs, named as the tab names them) with a link to the tab. Beside the period switch, "How these are counted" opens the guide's page on the Measures. The pull requests, and when their Builds began, come from each Feature's Logbook in `.factory/logbook/`, the Builds from the Logbooks and the ledger as the Fleet reads them, and the costs from `.factory/runs.jsonl`; a Feature built again on the same branch counts as one pull request, and a draft that no Build of its Logbook holds counts as a pull request but has no time or cost to measure. Merges and Autonomy ask the Code host which of those pull requests merged, when, and who made their commits (`pullState`; GitHub and Azure Repos have it), at most once an hour, and keep the answers in `.factory/measures.json` for 180 days, enough for 90 days and the 90 before; a merged pull request is not asked about again, and a pull request opened since the last read shows as "not read yet" ("of 19 drafts, 6 not read yet"), and the tab's heading says when the merges were last read ("merges read 09:56 PM, once an hour"), apart from the run header's read of the open pull requests. A Code host module without `pullState` ([Custom adapters](docs/custom-adapters.md)) gets the tab without Autonomy, merges and the spend per merged pull request, and the tab says why in plain words. Nothing is sent anywhere: the measures come from `.factory/` and the Code host alone. A Feature's page (`/features/42`) has a **Copy Case file** button over its content, at the right, which puts the Feature's Case file on the clipboard: the button reads "Copying…" while the page reads the Tracker and the Code host, then "Copied". If the browser refuses the copy, the page shows the Case file selected in a read-only box, to copy with Ctrl+C (Cmd+C on a Mac) beside a link to the file, and a read that fails says what the page answered; it can be reached and pressed from the keyboard. The page serves the same Markdown at `/features/42/case-file.md` as `text/markdown`, made by the module `nightjar diagnose` prints from, so the button and the command never differ ([Diagnose a stuck Feature](#diagnose-a-stuck-feature-nightjar-diagnose)). It reads the Tracker and the Code host the page already holds, and writes nothing; a read that fails says `could not read` in its section and the rest still prints. A Feature nothing was recorded for on this machine has no button, and its Case file answers 404. `nightjar logbook FEATURE` prints a Feature's Logbook on the terminal, and `nightjar logbook --session ID [--full]` one Session ([The Logbook](#the-logbook)). `nightjar diagnose FEATURE [--out FILE]` prints a Feature's Case file, one Markdown document to paste into a conversation when it is stuck ([Diagnose a stuck Feature](#diagnose-a-stuck-feature-nightjar-diagnose)). `nightjar intake [--port PORT] [--host HOST]` runs the Sources ([Make Features from Sources](#make-features-from-sources)).

A run that reaches Claude's usage limit pauses, and the Pause belongs to the Claude login, not to the repo (ADR 0019). Nightjar stores it in the login's config folder (`CLAUDE_CONFIG_DIR`, else `~/.claude`; `--profile` and `profile` pick another) as `nightjar-pause.json`, so every repo's run on that login, and `nightjar ui` with no run going, sees which limit it was and when it ends. A run you start before that time says it is paused, which limit and until when, and starts no Session: `--watch` waits and goes on at the reset, `--once` and `nightjar <id>` end with exit code 1. A Pause whose reset has passed is forgotten. The daily limit's Pause stays in the repo's `.factory/`. `nightjar ui` finds the login from the terminal's environment and the `profile` in `config.json`; a run started with `--profile` on another login than that is shown only through its own repo's page.

A Pause on the usage limit loses no work (ADR 0019). The Session the limit cut off, in a Ticket's build, a Quick round, a fix round, a Step, a Review round or a Feedback round, leaves the Feature's worktree as it was, and a note beside it in git's own folder for the worktree (`nightjar-cut`) records the Session, what its piece of work had spent and how many fix rounds and Quick rounds it had begun. While that note is there, a run opens the worktree as it stands, without cleaning it or taking in the remote branch. After the reset, the next build goes straight to that piece of work and resumes the same Session (`claude --resume`) with a prompt to go on from where it stopped. It runs under what is left of the same cap, and the fix rounds and Quick rounds go on counting from where they were, so the resumed Session spends no fix round, retry or attempt. The Logbook shows the Pause between the Session's two halves, followed by "Session resumed". A Session that can no longer be resumed has its work thrown away onto an attempt branch, and its piece of work runs again from the start, as any other Pause's does. That happens when Claude Code no longer has the Session on this machine, or when the build no longer goes to its piece of work next, such as a Ticket that lost its ready Signal. The daily limit's Pause comes before a Session starts, so a Session it holds up is not cut off: work in flight goes as before, unless it was resumed from a cut, which stays kept. A Usage reserve also comes before a Session starts, but it is the Claude login's limit: when it refuses a Quick round or a fix round of work whose Session already ran, that work is kept and its Session resumed after the reset, as for a cut.

Before building, Nightjar checks the API-key choice, Node, `factory.json`, the Tracker and Code host logins (`gh`, or the Azure DevOps sign-in, and the Azure Repos repo when it is the Code host), that `claude` is installed and signed in, and commit signing, and prints what it found. A build stops at the first check that fails; `doctor` runs every check and lists each result as `ok`, `FAIL` (with how to fix it) or `skip` (when `factory.json` could not be read, so the logins it names are not tried). `doctor` refuses a repo with no check command. Exit code 2 means it refused to start, or a check failed; the message says why.

Ctrl-C once stops the run: the running session ends and the work on its Ticket is thrown away; Ctrl-C again quits at once. On macOS, Nightjar keeps the machine awake while it runs.

### Stop and restart a run

To change how a run is set up, such as giving it more Slots with `--parallel N`, stop it with one Ctrl-C and start it again. Nothing already built is lost:

- The Tickets already built stay as commits on the Feature's branch, and its worktree stays.
- The Ticket being built is built again from the start, so its session counts toward `dailyUsd` twice. Stop just after a Ticket is committed to lose nothing.
- No draft pull request opens, and the Feature's Status note says it was stopped.
- Nightjar takes the Go (`factory-go`) off a Feature when it starts building it, so a stopped Feature is not in the Queue. Put the Go back on it, still assigned to you, before you start the run again.

The next run goes on from the Feature's branch, building only the Tickets left.

### The page in a window of its own

`nightjar ui` serves the page at `http://127.0.0.1:4545`. Chrome and Edge can install it as an app: open the page, then the install icon at the end of the address bar (or the menu's **Cast, save and share → Install page as app**). It opens in a window with no tabs and no address bar, which you can keep on a monitor of its own: a link to the Tracker or the Code host opens in your browser, not in that window, and launching the app again brings the open window forward. The app is the address, so it opens whatever repo's `nightjar ui` is on that port; the window's title names the repo. It shows nothing while `nightjar ui` is not running.

## What you get

- **One branch** per Feature, `factory/<id>-<title-slug>` (or under `branchPrefix`), with one commit per Ticket, pushed to `origin` on GitHub, or to the repo `factory.json` names on Azure Repos.
- **One draft pull request** per Feature. On GitHub each built GitHub issue is placed as `Closes #N`, so GitHub closes it on merge; any other Ticket by its plain reference, `AB#N` for an Azure DevOps work item (which the [Azure Boards app](https://learn.microsoft.com/azure/devops/boards/github/) links once it is installed on the repo) or a Tracker module's own text. On Azure Repos each built Ticket from Azure DevOps Boards in the same organization is attached as a linked work item and named `#N`; a Ticket from anywhere else is named in the description by a link to its page, because Azure Repos reads `#N` as one of its own work items. Azure Repos keeps 4000 characters of a description, so a longer one is cut, never its references. When every Ticket is built and the check passes, the Feature itself is placed as a reference too, the same way, so it closes or links with its Tickets. Nightjar never completes or abandons the pull request. It leaves it a draft, and under `--watch` publishes it, taking it out of draft, only when `factory.json` sets `publish` and the Feature is ready (see `publish`). When the review is on, its summary is the pull request's first comment. The body lists what was built, then an **Assumptions** section: the choices each Ticket's Session made where the Ticket left the answer open and built on rather than asking, by Ticket in the order built, for you to check. A Session names them in its structured answer (a Quick or fix round of the Ticket adds its own), and Nightjar keeps them in the Ticket's commit message as an `Assumptions:` paragraph of `- ` lines, so a Ticket an earlier run built is still listed when a later run rewrites the body. A Ticket that named none is left out, and the section too when none did. After it comes **Tests and check files no Ticket asked to change**: each test the branch edits or deletes that its base already had, and each file the check reads that the branch changes (`package.json`, `tsconfig*.json`, the config of the common test runners, linters and formatters, `pyproject.toml`, `Makefile` and the like), unless a Ticket or the Feature names it by its path or its file name. A test the branch only adds is not listed, since it weakens none. Nothing is refused and the Review's verdict is unchanged: the list is there so you check that a changed test still holds the code to what it did.
- **Answers to feedback** on that draft pull request. When the Feature gets the Go again, Nightjar runs one **Feedback round** before the review. It runs if the pull request is still open and has trusted feedback that no commit has answered. Feedback is a review comment (on a line or in the conversation), a review with a body, or a failed check on the head commit. Trust follows the Tracker's rule: `factory.json`'s `trusted` list, else write access on GitHub, or the project's Contributors group on Azure Repos. Feedback from anyone else never reaches the agent. The round goes through the check and its fix rounds and lands as one commit with a `Factory-Feedback:` trailer. The trailer names only the feedback the round answered, and after the push Nightjar replies to each one with that commit. A round whose check stays red, that reports itself blocked, or that answers nothing is thrown away and kept on the branch's `-attempt-feedback` side branch. The Feature then gets needs info and a comment naming each piece left unanswered and why. The pull request body gains a Feedback section: the branch's rounds, their cost, and what the last round left unanswered. Nightjar replies, and the reviewer resolves the thread. A Code host module without `feedback` and `reply` builds as before.
- **A Feedback round with no Go** under `--watch` and `--once`. When no Feature with the Go waits, Nightjar takes a Feature assigned to you whose open pull request (on its `factory/<id>-…` branch) a trusted reviewer requested changes on after the last `Factory-Feedback:` commit, or after it opened when it has none, and that carries neither working nor needs info. The round runs as above, and its commit also names the request in a `Factory-Feedback-Asked:` trailer. These trailers count the automatic rounds of a pull request: after 5, a request for changes starts no round; the Feature gets needs a person and a comment saying why, and only a new Go starts another. `nightjar doctor` lists such Features as `would answer feedback on #N`. This needs a Code host with `openPulls` besides `feedback` and `reply`; GitHub and Azure Repos have it. On Azure Repos the request is a trusted reviewer's vote of Waiting for author.
- **`.factory/status.json`**: what Nightjar is doing now and what it did last, rewritten at every change.
- **`.factory/runs.jsonl`**: one line per session, with its outcome (in words), cost and effort, and an `end` that says how the session ended without the words: `done`, `failed`, `paused`, `stopped`, `questions` or `gaveUp`. A line written before `end` existed has none. A Quick round or a fix round resumes the session of the work it mends and gets a line of its own, with only what that round spent: Claude Code reports a resumed session's whole cost so far, so Nightjar takes the round's own use from its result line (`model_usage_since_last_result`) or, from a Claude Code that does not give it, subtracts what the session's Transcript last reported. A round's `--max-budget-usd` is the round's own, as Claude Code counts it. A ledger written before that counts each round's session again: [`nightjar repair-ledger`](#repair-an-older-ledger-nightjar-repair-ledger) repairs it. Each session's Transcript is in `.factory/logs/`: what Claude Code printed, after a first line of Nightjar's own (`"type": "nightjar"`) at the start of each process that holds the prompt it was given, as Claude Code does not print a prompt back.
- **Worktrees** under `~/.nightjar/worktrees/`, outside your checkout, which is never touched, and one base worktree per repo, `.base`, where a [Base run](#a-red-check-the-flake-re-run-and-the-base-run) checks a base commit. Add `.factory/` to the repo's `.gitignore`.
- **`.factory/base-runs.json`**: the run's Base runs, one per base commit, while the run lasts.
- **`.factory/logbook/<id>.jsonl`**: each Feature's Logbook, the decisions Nightjar made between its sessions (see below).
- **`.factory/measures.json`**: what the Code host last said of each pull request opened in the last 180 days (merged or not, when, and its commits), written by `nightjar ui` at most once an hour for its Measures tab, and by `nightjar retro` before its session, for the Corrections.
- **`.factory/plans/retro-<date>.md`**: the Feature file a Retro proposes (see [Learn from failures](#learn-from-failures-nightjar-retro)).
- **`.factory/plans/survey-<date>.md`**: the Feature file a Survey proposes (see [Find code that is hard to change](#find-code-that-is-hard-to-change-nightjar-survey)).
- **`.factory/retros/retro-<date>.json`**: what each Retro found, whether it proposed a change or not: its summary, each piece of evidence with its category, its proposals, its For Nightjar text, the Feature made from it, and whether the last merged Retro Feature helped (see [Learn from failures](#learn-from-failures-nightjar-retro)).

### A red check: the Flake re-run and the Base run

Before the first fix round of a piece of work, Nightjar asks whose a red check's failing tests are. It reads them from the check's output (the `gate`'s failing-test pattern, Vitest's by default), so a check that names no failing test goes straight to the fix rounds.

- **The Flake re-run.** When no failing test is in a file the Feature's branch changed, the check runs once more on the same commit. Green, the tests were flaky: no fix round is spent, the Logbook records a `flaky` decision, and the draft lists them under "The check had a flake". A test whose name gives no file counts as in the change, so it gets no re-run.
- **The Base run.** When the re-run stays red and every failing test is still outside the change, Nightjar runs the check once on the base commit the branch holds (its merge-base with the remote base branch), in a base worktree of its own beside the Feature worktrees (`~/.nightjar/worktrees/<repo>-<hash>/.base`), outside the sandbox. That worktree is checked out detached at the base commit, reset and cleaned between Base runs, and runs `setup` only when it is new or a file setup installs from changed. The Base run gets no re-run of its own: a test the base fails once is the base's. Each failing test is then judged on its own ([ADR 0029](docs/adr/0029-a-check-red-only-on-the-base-passes-and-the-base-is-run-to-tell.md)):
  - A test the base fails too is a **Base failure**. A check whose only failing tests are Base failures passes, with no fix round, and the Feature goes on to its next Ticket.
  - A test the base passes is the Feature's own, even outside its files. The fix rounds run on it, and their prompt says the base passes it and names the Base failures as already red. Whether a round left "the same failure" is judged on the Feature's own failing tests alone.
  - A Base run that cannot answer (its `setup` fails, its check cannot run, or it names no failing test) leaves the fix rounds as they would be without it.

One Base run serves the whole run: a later Ticket or Feature on the same base commit reuses its answer, one that answers nothing included, and one that arrives while it runs waits for it. Every later check on that base commit is judged against it. The answers are kept per run in `.factory/base-runs.json` and dropped when the run ends, so a later run, on a machine that may have changed, judges afresh. Each Base run a piece of work is judged by is a `baseRun` decision in its Logbook: the base commit, the base's failing tests or why it had no answer, each test's verdict, and whether the answer was shared.

A Feature that ends its build with Base failures is not handed back. Its draft pull request gets a "Red on the base too" section listing the tests and the base commit, and its publish mark says `complete=no`, so `publish` never takes it out of draft, and its Status note's headline says it is built and the check is red on the base too. It gets no needs info, and its Review runs as for any Feature whose Tickets all passed.

#### The report Feature

A base that is red reaches you once per repo, not once per Feature. Each Base run the store records is watched by `src/base-report.ts`, which keeps one **report Feature** on your Tracker for the repo. It is made through the Tracker's `createFeature`, with no Go, no Signal and no assignee, and its body starts with the hidden marker `<!-- nightjar:base-red -->`. A second hidden line, `<!-- nightjar:source=base-red key=<repo> -->`, is what the Tracker's marker search finds it by, as it finds a [Source](#make-features-from-sources)'s Features, so a run finds the report again, on this or any later run, and never makes a second one for the repo. It is written outside the sandbox, as a build's other Tracker calls are, and never from the end of a build.

- **A red Base run** on a commit of the base branch opens the report, or rewrites the one already open when the base commit or the tests changed. Its body names the base branch, the base commit and the failing tests, and what the Code host's checks say of that commit. When they pass, it says the cause is this machine (an OS limit, a tool version), not the code. On a Code host that cannot read a commit's checks (the optional `commitChecks`, which GitHub has and Azure Repos does not), or when that read fails, it says only that the base is red here, and claims nothing about them.
- **A green Base run** on the head of the base branch closes it through the Tracker's optional `closeFeature`, unless it carries the Go: then it is your Feature, and Nightjar only rewrites its body to say the base is green. On a Tracker without `closeFeature`, or one that refuses, it rewrites the body to say the base is green and leaves it open for you to close.
- **A Base run that could not answer** changes nothing.

Give the report Feature the Go (and assign it to yourself) to have Nightjar fix the base: it is built like any Feature of one Ticket. A Tracker without `createFeature` and `featuresFrom` gets no report, only a line in the run's output; one without `rewriteFeature` keeps the text the report was made with. Do not name a Source `base-red`: its Features would be taken for the report.

### Proof: a Ticket's tests run on the base

A test that passes without the Feature's change shows nothing, yet it reads as green in the draft like one that does. With `tests` in `factory.json`, Nightjar checks the tests each Ticket writes. Once a Ticket's check is green (green on Base failures too), the **Proof run** takes the test files the Ticket added or changed (those an entry's `files` match) and runs them on the base commit the branch holds, outside the sandbox, in the base worktree the Base run uses:

```json
"tests": [
  { "files": ["src/**/*.spec.ts"], "run": "npx vitest run {files}" },
  {
    "files": ["e2e/**/*.test.ts"],
    "run": "npx playwright test {files}",
    "support": ["e2e/fixtures/**", "e2e/pages/**"]
  }
]
```

- It waits its turn in the base worktree with the Base runs, runs `setup` there when the worktree needs it, copies in the Ticket's test files and every file the Feature changed that matches a `support` glob, and runs each entry's `run` with `{files}` replaced by its own files, each quoted for the shell and relative to the worktree's root. A file two entries match goes to the first. The commands get the check's shell and environment, reserved ports included. Afterwards the worktree is put back as the base commit has it, the copied files removed.
- Each file's verdict is read from its command's output with the repo's `gate`, as a red check's is:
  - **proven**: the command fails on the base and the gate names a failing test whose name holds the file's path. The test shows what the Feature changed.
  - **not proven**: the command passes on the base. The test passes without the change.
  - **not run**: the command fails on the base but names no failing test in the file (it did not load, the runner crashed), the command could not run, or `setup` failed there. The reason is kept.
- A command that ran several files can fail for one of them alone. So when it fails and names no failing test in a file, that file runs again by itself, in the same turn: the entry's `run` with `{files}` holding just that file, with the same copied files, shell and environment. That run gives its verdict, read the same way: passing alone, it is not proven (and gets the Proof round); failing with a test named in it, proven; failing with none named, not run. A file whose command ran it alone is not run again, nor is any file when the command could not run or `setup` failed. A Proof run after a Proof round, and the one Proof run on the winning Take of Takes, re-run files the same way.
- A runner whose output the default `failingTest` pattern (a `FAIL name` line, as Vitest prints) does not read needs a `gate` whose `failingTest` names its failing tests with their file, or every red file comes out not run. A runner that reports a file it could not load as a failing test needs `gate.loadFailure` too, a pattern whose first group is that file (the default reads Vitest's `x.spec.ts [ x.spec.ts ]`): a name it matches is not counted as proof, so the file is not run, not proven.
- `nightjar doctor` warns, never fails, when a `tests` entry has `files` or `support` globs that match no file in the checkout, naming the entry and its globs, so a typo does not silently turn Proof off.
- There is no Proof run for a repo without `tests`, for a Ticket whose every changed file matches a `files` or `support` glob (a Ticket that only adds tests), for a Feature whose Workflow has `output: "note"`, or for a Ticket whose check stayed red. A Ticket built with Takes gets one on the winning Take only.

When a file is not proven, Nightjar resumes the Ticket's Session once, in a **Proof round**: these tests pass without your change, so make them fail without it, or say why they cannot. The Session is handed the files and the output of the commands that ran them on the base, cut from the middle as a fix round's report is: for a file run again alone, the shared command's output and its own run's.

- Its answer is the build answer, which may now list, per file, why it cannot fail on the base (a test of behaviour the base already has, say).
- After a round that changed files, the quick command, the check and its fix rounds run as after any Session, and then the Proof run once more; the Ticket's commit holds what the round changed. A round that changed nothing runs nothing again.
- A file still not proven keeps the Session's reason in the Proof section.
- A Ticket gets at most one Proof round, and none for a file not run or on the winning Take of Takes. It counts toward the Ticket's money cap (`limits.ticketUsd`), not its fix rounds, and it is not started when what is left of that cap, or of the day's limit, is under $1.
- Proof never stops a build: a round that gives up, fails, is paused, or leaves the check red after its fix rounds is undone, and the Ticket commits its green work from before the round with the first Proof run's verdicts. A pause then comes once the Ticket is committed.
- The ledger records the round and its fix rounds as step `proof`, and the draft's cost lines show it as `Proof round`. The status file, the live view and `nightjar ui` show it as `Proof round`; in the Steps bar the Tickets stage is passed after a round, as after a Quick round.

The Proof section names the acceptance criterion each test file shows. When the repo has `tests`, the build Session's prompt asks for an optional `tests` list in its answer, each entry a `{ file, criterion }`: a test file it added or changed, and the Ticket's acceptance criterion it shows, copied as the Ticket words it. A repo without `tests` is not asked, and a list it gets anyway is ignored.

- Nightjar keeps an entry whose file the Proof run covered (a test file the Ticket changed that an entry's `files` match, so none for a Ticket that only adds tests) and whose criterion is one of the Ticket's acceptance criteria, as the checklist under its "Acceptance criteria" heading words them. A leading `- [ ]` and the spacing are ignored when comparing, and the Ticket's own wording is what is kept. A file named twice keeps its first entry. The rest are dropped, without a word to the Session.
- The kept entries are written as `Factory-Test: <file> :: <criterion>` trailers on the Ticket's commit, one per file, so a later run reads them back from the branch (`git log --format=%B`). For a Ticket built with Takes they are on the winning Take's commit.
- The `bug` Workflow's `test` answer, and its "Test that shows the bug" section, are unchanged: `tests` is a separate list.

The draft gets a `## Proof` section listing, per Ticket, each test file and its verdict, with the reason beside one not run, or beside one not proven when the Proof round gave one, and `(shows: <criterion>)` after it when a criterion was named for the file; it is left out when no file ran. Each run writes the section again: a Ticket built on the branch that this run did not prove keeps the verdicts of its last Proof run, read from the Feature's Logbook. The Logbook gets a `proof` decision per Ticket, from its last Proof run, with how many files were proven, not proven and not run, and each file's verdict. Proof is advisory: it changes no Signal, no Review verdict and no Publish decision.

## The Logbook

A Feature's **Logbook** is every session Nightjar spent on it and each decision it made between them, in order: each red check with the gate report its fix round was handed, a flake and a Base run's verdict on each failing test, a Ticket's Proof run, work thrown away and why, each Step's verdict, the Review's issues, each Feedback round, the Signals it put on or took off, the draft pull request, a pause or a hand-over to a person, a `stopped` entry when a person stops a Build (with Ctrl-C as from the Fleet), and a fault that stopped the build with where it happened, as the sentence its comment says and as a `where` (the kind of work and its round), and its stack trace. It stays on your machine: nothing of it is posted to the pull request or the Tracker. `nightjar ui` shows it at `/features/<id>`, from each Feature's card on Today, the Board, the Table and the Overview, from a Build on the Fleet, and from the list of all Logbooks. A link to a Logbook or a Session says which view it is in (`?from=today`, `board`, `table`, `overview`, `fleet` or `measures`), and the page's head starts with a trail back to it, such as `Today › #264 SSO › Logbook`; a Session's goes through its Feature's Logbook (`Board › #264 SSO › Logbook › Session`), a Workflow's starts at Workflows (`Workflows › design-review`), and a link that names no view, or one the page does not have, starts the trail at the Board.

On a terminal, from anywhere inside the repo, with no login (it reads `.factory/` and calls neither the Tracker nor the Code host):

```bash
nightjar logbook 42                         # the Logbook of Feature 42, with each session's Transcript path
nightjar logbook --session SESSION_ID       # one session: the agent's text and a line per tool call
nightjar logbook --session SESSION_ID --full  # the same, with each tool call's result (Failed: where the call failed)
nightjar logbook 42 --follow                # the Logbook, then each new decision and the running session's lines, until the build ends
nightjar logbook --session SESSION_ID --follow  # one running session's lines, until it ends
```

`--follow` only reads: it never steers a session. With a Feature it moves from session to session as the build goes on and exits when the build ends. A Feature that is not building prints its Logbook, says so and exits. If Nightjar's process is gone in the middle of a build it prints a line saying the run stopped and exits 1.

Each session in a Logbook links to its page, `/sessions/<id>`, which shows its Transcript as Passages: what the Coding agent said (in the timeline as plain sentences, three lines at most, with the Markdown markers dropped), then a line for each Tool call it made before it next spoke (its kind, what it acted on, done or failed, and the time where the Transcript records it; a file it read, edited or wrote shows the file name first and the folder after it in muted ink, so a cut line keeps the name, with the whole path in the line's title; the tokens a message spent sit on the words' line and in the pane, never on a Tool call's line), split at each resume under the ledger's name for it (the build, a fix round). A header above says what the Session was and where it sits: its kind and how it ended (or that it is running, with its Feature, Ticket and kind from the Slot that holds it), its Feature and Ticket linked to the Tracker, its cost and duration, the repo, the base branch and the Feature's branch, which Build of the Feature it belongs to ("4th Build", counted from the Feature's Logbook as the Fleet counts Builds), its try when it retried after a passing fault, its model (the ledger line's, else the one the Transcript's start names), and its effort (the ledger line's: the one it was started with, or Claude Code's default when none was named; a line written before Nightjar recorded effort leaves the field out). It links to the Feature's Logbook at that Build, to the commit its Ticket built on the Code host (or, while the Build runs, the branch's compare view) and to the draft pull request, each where it exists. Any other field neither the ledger nor the Logbook has is left out rather than guessed. Under the header sit the Fleet's own actions on the Session's Build, offered only where that Build is the Feature's latest and its pull request has not merged, and only where the page can write to the Tracker: **Stop** on a Building Build whose run is alive, **Give the Go** and **Take over** on the Builds the Fleet offers them on. On a Build handed back for its Review, Give the Go's hover note says what it starts, the same line as the Feature page banner's Give the Go choice; its place and action do not change. Stop and Give the Go ask for a second press. Each is the Fleet's own write (`POST /fleet/<action>`), with its checks: the press is checked again against the Fleet as it is now, and a request from another site is refused. The page adds no other write. Runs of Tool calls that only read, and one command repeated with the same result, fold into one line. Selecting the words or a Tool call shows it whole in a pane beside the timeline: an edit as its diff, a command and its output, a subagent's prompt and answer. The Coding agent's words, and a subagent's prompt and answer, are drawn as Markdown, the same safe subset the Feature page uses for Tracker text (headings, lists, code spans, fenced blocks, quotes and emphasis; only an `http(s)` address becomes a link, which opens in a new tab with `rel="noreferrer noopener"`, any other scheme stays text, and raw HTML is dropped, never run), each keeping its own text direction. The code in the pane is highlighted in monochrome (a Bash command line, the contents a Read returned, and a fenced block in the words, which the Feature page's Tracker text gets too: strings, comments, numbers and the keywords most languages share, told apart by ink strength, weight and italic and never by a hue, the same for every language and picked from no file extension; a command's output is left plain, and so is the timeline), with the thinking before it folded and **Copy as text** for pasting into an issue (it copies the raw words, Markdown markers and all). In a Tool call that failed, each line of its output that looks like an error carries the fault mark and hue and the words "looks like an error" (for a screen reader and on hover): a line with `error`, `fail` or `failed` as a whole word in any case (`errorHandler` does not count), or one that starts a stack trace (its first word is `at`, or it starts with `Traceback`). It is Nightjar's guess about output from any toolchain, so it marks and decides nothing and the build loop never reads it; a Tool call that did not fail is never marked, and the output is otherwise plain. An output longer than 24 lines offers **Jump to the end of the output**, a link the keyboard reaches, where the error usually is. A bar above the timeline jumps to the first failed Tool call and the first loop (one call repeated three times, an edit undone, one command failing the same way twice) and lists each loop. Known secrets (GitHub tokens, Anthropic and AWS keys, private keys, and the value of any variable whose name holds TOKEN, SECRET, KEY, PASSWORD or PAT) are hidden on the page and in the copied text; the Transcript file is left as it was. `#passage-<n>` and `#call-<n>` link to one line. Up and Down move through the lines, Enter opens one in the pane and Escape comes back. While the session runs the page follows its end; selecting a line or scrolling up pauses that, and **Follow** goes back. A Context section above the timeline shows what the Session was given, apart from the Passages so a bad instruction can be told from a bad Tool call: the prompt its first process was given (the Ticket, its acceptance criteria, the Trusted comments and a Workflow's prompt as that prompt holds them), folded, and the tools it was allowed, with secrets hidden as in the Transcript. A Results tab under the timeline shows what the check said of the Session's work, as the Feature's Logbook holds it: each red check with the gate report its fix round was handed, a Flake re-run, and the Quick command when it failed. A fix round resumes the Session it fixes, so its results are the Session's; the entries of another Session of the Feature are not. A Session with none says so in the tab. **Compare with…**, under the header, lists the other Sessions of the same Feature, Ticket and kind (for a Review, the same axis), newest first, and is left out where there is none. `/sessions/<id>?with=<other>` shows the two tries side by side, each with its own header and its Transcript's timeline in a region that scrolls on its own, with no alignment between them; each line links to that Tool call on its own Session's page, where it is read whole. A `with` naming a Session of another Feature, Ticket or kind, itself, more than one Session, or something that is not a Session id, gets a 400 with a plain message. The compared page follows nothing: a running Session is shown as it stood when the page was drawn.

A session runs with nobody to ask, so a tool call its settings do not allow, such as a command `allowedCommands` does not list, is refused. Each session that had a call refused says so: `nightjar logbook` prints a `refused: Bash: npm test -- src/a.spec.ts` line under it, and its Logbook entry and its page in `nightjar ui` have a **Refused** field listing each call. In the transcript, `nightjar logbook --session` ends a refused call's line with ` (refused)`, and the session's page tags it **refused**. The transcript marks them only once the session has ended, as Claude Code names them in its last line.

`nightjar logbook` for a Feature or a session it has nothing about prints a message and exits 1; a wrong argument exits 2. A Feature built before the Logbook existed shows its sessions from `.factory/runs.jsonl`, with a note that its decisions were not recorded.

When a build hands a Feature back because its Review still asks for changes (its Review rounds ran out, one was thrown away, or the Review left issues only a person can settle), it records what the person needs, on the `needs-info` event in `.factory/status.json` and on the Logbook's `handed` entry: `open`, the **Open issues** (each with its `axis`, `text`, `path` and `line` where it has them, and `fix`, `agent` where a Session should fix it and `person` where a person must settle it), in the Review's order; `rounds`, the Review rounds the build used (`used`) of `review.fixRounds` (`limit`); `head`, the draft's head commit when the Feature was handed back; and `reviewUsd`, what that run's Review and Review rounds cost. Every field is optional, so a file written before them still reads, and `nightjar ui` never reads the pull request body for them. The Feature's Logbook page then lists each Open issue under the "Handed back" line, with its axis, its file and line, and whether a Session should fix it or a person must settle it, and says "Review rounds used: 2 of 2" under the list. Under that, a line says "The draft conflicts with its base branch, so it cannot merge as it is" when the Code host's last read says the draft conflicts (read live, never recorded, since a conflict changes whenever the base moves; none where the Code host cannot tell), and a line says "The branch changed after this Review; these may be fixed." when the draft's head commit read live is not the recorded `head` (none where no `head` was recorded). Both show on a hand-back without Open issues too, where the page can tell. Last in the banner come the person's choices, each with one line that says what it starts: **Give the Go** (a new build that answers any replies, then runs the Review again with fresh Review rounds), **Reply in the Review thread, then Give the Go** (a Feedback round takes the reply first), **Fix it by hand** (push to the branch, then mark the pull request ready) and **Accept** (mark the pull request ready as it is). Give the Go comes first when every Open issue is a Session's to fix, and the reply comes first when any is a person's. Give the Go is the one button, offered where the Fleet offers it (the page writes only Signals, ADR 0021); the other three are a line each with a link to the draft pull request. Beside them, "Last run's Review and Review rounds: $3.25" is what the recorded `reviewUsd` says that run cost, a fact about the last run and no forecast, and left out when none was recorded. The Fleet row of such a Feature, and its card in Today's Your move, say the first Open issue with its axis ("Spec: the empty case is missing +2 more", the "+N more" counting the others) in place of the reason's words; the whole reason stays in the card's drawer and the row's tooltip. On the Logbook's map, the Feedback round before such a hand-back stays "answered", the Review after it says "changes: 2 Open issues", and the entry that ends the Build names the Open issues (axis, text, file and line). A hand-back from before Open issues were recorded keeps its headline and shows the choices too, and its row and card keep the reason; a Build handed back for a question or a note keeps its one line. `@nonameolsson/nightjar/run` exports `HandedReview`, `OpenIssue` and `ReviewRounds`, `reviewChoices` (each choice's `label` and `line`, in the order to list them for a list of Open issues) with its `ReviewChoice` type, and a handed-back Build's `handed` in `RunView.builds` carries the record. `npm run ui:dev -- review-handed` draws it.

The Logbook page in `nightjar ui` says when lines of a Feature's Logbook file could not be read (a line that is not JSON, or that the schema rejects): "N Logbook lines unreadable", under the Feature's heading. The notice is absent when every line read. `/run` does not carry the count.

## Diagnose a stuck Feature: `nightjar diagnose`

When a Feature is stuck (stopped, handed back, red, or left on the working Signal), `nightjar diagnose` prints its **Case file**: one Markdown document with everything Nightjar knows of it, from this machine and from the Tracker and the Code host, to paste into a conversation with Claude Code in place of a ticket, a pull request, a Logbook and a transcript pasted one at a time.

```bash
nightjar diagnose 42                 # print the Case file of Feature 42
nightjar diagnose 42 --out case.md   # write it to case.md, and print the file's path
nightjar diagnose 42 --offline       # make no Tracker or Code host call
```

Like `nightjar logbook`, it runs from anywhere inside the repo. It reads `.factory/` and the Feature's worktree and branch with git on this machine, which needs no login and fetches nothing; and, through the Tracker and Code host in `factory.json`, the Feature, its Tickets, its comments and its pull request, which need the login a build needs. Those reads only read. A read that fails (a missing login, a Tracker that is down, no `factory.json`) writes `could not read: <reason>` in its place, every other section still prints, and the command still exits 0. `--offline` makes no Tracker or Code host call at all, so a Case file can be made without a network, or when the login is the problem, and says so in the `Tracker` and `Pull request` sections. It posts nothing anywhere; where the Case file goes is up to you.

Its sections are level-2 headings, always these, in this order; a section with nothing to say says so in one line:

| Section | What it holds |
| --- | --- |
| `Where it stands` | The latest Build's state and why (as the Fleet shows it), whether the last run here ended or was left with no live process, and with the Tracker read whether that makes it a Stranded Feature (with `--offline` or a failed read it says it cannot tell), the last thing that run recorded, the Slot that holds the Feature now, and whether the run is running or paused |
| `Logbook` | The Feature's Logbook, as `nightjar logbook 42` prints it |
| `Last gate report` | The last gate report a fix round or Quick round was handed, whole |
| `Refused calls` | Each tool call a session's settings refused, with its session |
| `Failed Sessions` | The end of the transcript of the three latest sessions that failed or were handed back, latest first |
| `Faults` | Each fault that stopped a build, with where it happened and its stack trace |
| `Cost` | The Feature's cost and each session's outcome, from `.factory/runs.jsonl` |
| `Worktree` | The worktree's path, head, commits not on the remote branch, `-attempt-*` side branches and uncommitted files, or that it is missing |
| `Branch` | The branch against the remote base as last fetched: their merge-base, how many commits the base has moved since, and how many the branch holds; and, from the Code host, whether a pull request of the branch already merged |
| `Tracker` | The Feature's Signals and assignees; its Status note in full; Nightjar's latest comments on it (the last five, each hand-back with its Next step), quoted; and each Ticket with its Signals, its blocking links and whether its commit is on the branch (its `Factory-Ticket` trailer, on the pull request's commits or on the branch in git here) |
| `Pull request` | The pull request's link, whether it is open (a draft, or out of draft) or merged, and its commits with their `Factory-` trailers; a commit with none is a person's |
| `Versions` | Nightjar's and Node's |

It is safe to paste: GitHub tokens (`ghp_`, `gho_`, `ghs_`, `github_pat_`), Anthropic keys (`sk-ant-`), credentials in a URL (such as an Azure DevOps PAT) and `Authorization:` and `Bearer` values become `[redacted]`, and your home folder is written `~`. It is capped near 60 KB, each section with its own share; a section cut to its share says how much was left out and the command that shows it whole, such as `nightjar logbook --session SESSION_ID --full` for a transcript.

Nightjar's own comments are told apart from people's by the marks it writes: the Status note opens with its hidden marker, and every other comment of Nightjar's ends with the `_Built by Nightjar._` signature. A comment by a person is counted and left out. The Case file asks only what a Tracker and a Code host must answer, and the optional methods it reads with are `pullState`, `nightjarDrafts` (to tell a draft from a pull request taken out of draft) and `mergedPulls`; an Adapter without one gets a line saying so in its place, and the rest of the section prints. The `Tracker` and `Pull request` sections are capped like the others and cleaned the same way.

`nightjar diagnose` for a Feature nothing was recorded for on this machine prints a message and exits 1; a wrong argument exits 2.

Working from `nightjar ui` instead, press **Copy Case file** on the Feature's page ([Run](#run)): it copies the Case file `nightjar diagnose 42` would print, with the Tracker and the Code host the page holds, so you need no terminal. The page serves it at `/features/42/case-file.md`.

## Talk to Nightjar from Claude Code: `nightjar mcp`

`nightjar mcp` serves this repo's builds to an MCP client, such as Claude Code or Claude Desktop, so you can ask "what is Nightjar building?" or "why did #42 fail?" in a conversation, and have it give the Go again. Add it once, in the repo:

```bash
claude mcp add nightjar -- nightjar mcp
```

The client starts it as a process in the repo and talks to it over stdio; it stops when the client closes it. It serves one repo, the one it starts in, as `nightjar logbook` and `nightjar diagnose` do. Its tools:

| Tool | What it does |
| --- | --- |
| `status` | Whether the run is going, the latest Build of each Feature (Queued, Building, Handed back, Draft opened, Failed or Stopped, with why and its draft), and what waits on you, from `.factory/` alone |
| `case_file` | A Feature's Case file, as `nightjar diagnose` prints it; `offline` makes no Tracker or Code host call |
| `logbook` | A Feature's Logbook, as `nightjar logbook 42` prints it |
| `session` | One Session, as `nightjar logbook --session ID` prints it; `full` adds each tool result |
| `give_go` | Give the Go again, as the page's button does |
| `take_over` | Take over, as the page's button does |
| `stop` | Stop a running Build, as the page's button does |

The three that write are the page's own ([ADR 0021](docs/adr/0021-the-fleet-stops-retries-and-hands-back-a-build.md)) and checked by the page's own rule, across this repo and the other repos your runs build in: Give the Go only on a Feature whose latest Build Failed, was Handed back or was Stopped and that does not carry the Go, Take over on one that is Queued, Building, Failed or has its draft, neither on a Feature whose draft merged, and Stop on one in a Slot. A tool refused says why, and changes nothing. Give the Go and Take over write a Signal on the Tracker in the name of the login a build uses, so they need it; the reads of `.factory/` need none. Give the Go starts a build that spends money, so the server tells the client to use it only when you ask.

With no sign-in of its own, `nightjar mcp` can do what you can do in a terminal in the repo, and no more: it listens on no port, and only the client that started it reaches it.

## Check a Feature before the Go: `nightjar preflight`

The Preflight a build runs before its first Ticket, on demand. Run it once you have written a Feature and its Tickets, before you give it the Go, to learn whether its Sessions can build it in the sandbox: a library the Tickets need that is not in the lockfile, a command `allowedCommands` does not allow, a decision the Tickets leave open.

```bash
nightjar preflight 42     # buildable, questions, or out of reach with the reason
```

It runs the same checks a build does, opens the worktree a build of the Feature would use, runs `setup` there, and then one Preflight Session: Read, Glob and Grep only, in the sandbox, on `preflight.usd` and `preflight.minutes` ($1 and 10 by default) and the Preflight's `model` and `effort`. It runs whether or not `preflight.enabled` is set. It changes no Signal, posts no comment and writes no Status note, so the Feature needs neither the Go nor an assignee. It refuses a Ticket (run it on its Feature) and a Feature a run is building now.

It prints the answer: buildable exits 0; questions (numbered) and out of reach (the reason, and where a fix usually goes) exit 1, as do a Preflight that gives no answer, a `setup` that fails, and a day whose limit is spent. A Preflight Session that ends on a Passing fault is tried again, within `preflight.usd` and `preflight.minutes` (a retry starts with a quarter of its cap left, so the default $1 retries from $0.25). The Session is a ledger line like a build's, one per Try, so it counts against the day, and after buildable a build of the Feature on this machine does not run the Preflight again.

## Learn from failures: `nightjar retro`

A **Retro** reads the sessions of the last 30 days that failed or handed their work back to a person, the issues the Review raised, the questions the Preflight asked, and the **Corrections**, what a person changed on Nightjar's pull requests before merging them, and proposes changes to the repo's own guidance so later sessions fail less: `CODING_STANDARDS.md`, `CLAUDE.md` or `AGENTS.md`, a skill, a lint rule or check, or `factory.json`.

```bash
nightjar retro            # writes .factory/plans/retro-<date>.md for you to read
nightjar retro --create   # also makes that Feature on the Tracker, with no Signal
```

It runs the same checks a build does, then reads `.factory/runs.jsonl` for the failed sessions: a session that failed, asked questions, gave up or reported itself blocked. A pause and a person's stop do not count. From every Logbook in `.factory/logbook/` it reads the Review's issues and the Preflight's answers of the same 30 days. It hands the latest 20 failed sessions, each with the end of its transcript from `.factory/logs/`; the newest 100 Review issues, one line each with its Feature, axis, who the Review said fixes it, file and line, problem, and how it ended (fixed when the next Review of its build no longer raised it, declined by a Review round with its reason, still there at the build's last Review, or left to a person); and the latest 20 Preflights that asked questions or said out of reach, with their questions or reason from the Logbook in place of the transcript's end; and the newest 10 Corrections; all to one session that only reads, and tells it how many of each it left out. That session runs with the review's tools and settings: no Edit, no Write, and only git's read commands. It may read the repo and every transcript, and it answers with a Feature file that groups its proposals by category, the most severe first: **navigation** (the agent could not find something), **automated checks** (a check would have caught it), **coding standards** (a standard it broke), **guidance size** (a CLAUDE.md too long to follow), **tool economy** (a command it lacked), **no-ops** (a session that did nothing), **information access** (something it could not read) and **Ticket gaps** (what the Feature or its Tickets lacked, such as a criterion for what went wrong or a decision left open). It prefers a lint rule or check to another sentence in CLAUDE.md, and never proposes loosening what a session may do. It groups the Review's issues itself: one raised on several Features and fixed each time calls for a lint rule, a type or a spec; one Review rounds keep declining calls for a change to the standard itself; a Spec issue usually points at a Ticket gap, a Standards issue at the repo's guidance.

A **Correction** is a pull request Nightjar opened that merged in the 30 days, whenever it was opened, with a commit of a person's on it (one with no `Factory-` trailer) or Feedback a Feedback round answered. A draft a person rewrote by hand counts as a success, yet what they changed is the clearest sign of what the build got wrong. Before the session, Nightjar asks the Code host again which of its pull requests merged and what their commits are (as the Measures do, into `.factory/measures.json`, but now rather than within the hour), and, when there is a Correction, fetches the base branch from origin, both outside the sandbox; a fetch that fails is said, and the Retro goes on with the checkout as it is. For each Correction the session gets its pull request and Feature, when it merged, the newest commit the Feature's Logbook records before the merge (Nightjar's last: a Ticket's, a Review round's, a Feedback round's, a Pull-check fix's or a Conflict fix's), the person's commit messages, and the text of each Feedback a round answered, as the Logbook keeps it. It reads the diffs itself with git, from Nightjar's last commit to the merge on the base, which works after a squash merge too. A reply that picks one of a Review's Choices is a decision, not a Correction, and is left out. Feedback answered before the Logbook kept its text is named by its id and counted. A Code host that cannot say which pull requests merged gives no Corrections, and the session is told why.

Each piece of evidence is listed under a ref, `F1` the oldest failed session, `R1` the newest Review issue, `P1` the oldest Preflight answer and `C1` the newest Correction, and the Retro labels every ref with one of those categories, or `none` for a one-off or a fault of the machine. A Ticket gap only Nightjar could close, in its `/nightjar:feature` skill or `docs/ticket-contract.md`, goes in a **For Nightjar** text, never a Ticket: Nightjar adds it to the Feature file's body under a `## For Nightjar` heading, for you to take to Nightjar.

Nightjar checks the file as `nightjar create` would and writes it to `.factory/plans/retro-<date>.md` (`-2`, `-3` for a later Retro on the same day, so an edited file is never written over). A file out of shape is still written, with each fault named, and the command exits 1. With `--create`, Nightjar makes the Feature through the Tracker as `nightjar create` does: the Feature carries no Signal until you assign it and give it the Go.

Whether it proposes a change or not, the Retro records what it found in `.factory/retros/retro-<date>.json`, of the same name as its Feature file: when it ran, the 30 days it read, its summary, each piece of evidence (its ref, where it came from, its full id, such as the session id of a failure or, for a Review issue or a Preflight answer, its Logbook entry as `<feature>@<time>/<kind>`, and for a Correction its pull request's url, with its Feature, its time (a Correction's merge) and its category), each proposal with its title, category, severity and the refs it rests on, and the For Nightjar text.

Nightjar, not the Session, ends the Feature file's body with a hidden marker, `<!-- nightjar:retro=retro-<date> -->`, which names the record. When a Feature is made from a file with the marker, by `retro --create` or by `nightjar create .factory/plans/retro-<date>.md` later, Nightjar writes the new Feature's id into that record as `feature`. A record that is missing or unreadable is a warning: the Feature is made all the same, just not linked. A file without the marker is made as any other.

That link is how a Retro learns whether the last one helped. Before the session, Nightjar picks the newest record in `.factory/retros/` whose Feature's pull request merged after that Retro ran (the record's `feature`, the pull request its Logbook opened, and the merge time in `.factory/measures.json`), and gives the session that record and its merge: the session may then propose removing or rewriting guidance that did not help, not only adding more. After the session, Nightjar opens the Feature file, right under its title, with a **Did the last Retro help?** section, and keeps the same counts in the new record as `help`: for each category the last Retro proposed in, the evidence its record labelled with it (before the merge, over its 30 days) and the evidence this Retro labelled with it dated after the merge (from the merge, or from the start of this Retro's 30 days when the merge is older), with the builds started in each window. The counts are Nightjar's, from the two records, never the session's. With no earlier Retro whose Feature merged, or a Code host that cannot say what merged, there is no section. Without running a model, the **Retros** section of `nightjar ui`'s Measures tab compares, for every Retro whose Feature merged, the Builds of the 30 days before the merge with those after it ([Run](#run)).

With no failed session, no Review issue, no Preflight that asked or said out of reach and no Correction in 30 days it says so, starts no session, and exits 0. The Retro costs one session of at most $5 and 15 minutes, fixed, not settings; a session that ends on a Passing fault is tried again within them, each Try a line in the ledger. Its cost is a line in `.factory/runs.jsonl` with step `retro`, so it counts against `dailyUsd`, and it does not start once the day's limit is reached. `--use-api-key`, `--profile`, `--model` and `--effort` work as they do for a build.

## Find code that is hard to change: `nightjar survey`

A **Survey** steps back from the Features and looks for code that has grown hard to change: a shallow module with a wide interface, logic split across files that always change together, a large file many Features touch, a module with no tests. It proposes one refactor of it as a Feature file, and changes no code.

```bash
nightjar survey            # writes .factory/plans/survey-<date>.md for you to read
nightjar survey src/ui     # looks at that folder (or file) only
nightjar survey --create   # also makes that Feature on the Tracker, with no Signal
```

It runs the same checks a build does, then measures the repo from git alone, with no parser, so it works in any language:

- the largest tracked text files, by lines (lock files, binary files and files over 1 MB left out);
- the files changed most in the last 90 days, by commits;
- the pairs of files that changed together in at least 3 of those commits;
- the source files whose name no test file's path holds;
- the decisions in `docs/adr/`, by title.

Which files are source and which are tests is yours to say in `factory.json`, as globs relative to the repo's root:

```json
{ "survey": { "sourceFiles": ["src/**/*.ts"], "testFiles": ["**/*.spec.ts"] } }
```

Leave either out and Nightjar guesses it from common extensions (`.ts`, `.py`, `.go` and the like) and test names (a `test`, `tests`, `spec`, `specs` or `__tests__` part of the path), and says so: on the terminal, and to the session, which then reads that list as a hint.

Merges, and commits that touch more than 30 files (a rename, a format run), count for nothing. `PATH` narrows the measures, and the session's focus, to the tracked files under that folder or file, from where you run the command. A path outside the repo, or one git tracks no file under, is refused with exit code 2 before any session.

One session that only reads gets the measures, and runs with the review's tools and settings: no Edit, no Write, and only git's read commands. It reads the code the measures point at, `docs/adr/`, `CODING_STANDARDS.md`, and `CLAUDE.md` or `AGENTS.md`, ranks the candidates, and writes a Feature file for the top one only: one refactor builds on one branch, and one candidate per draft pull request stays reviewable. The file's body says why that candidate was chosen, with the measures as evidence, then ranks the others, one line each, for the next Survey or for you. Its Tickets each keep the check green and change no behaviour, with a characterising test first where the code has none. It never proposes undoing a decision in `docs/adr/` without naming the ADR and why it no longer holds, and never proposes loosening what a session may do. When no candidate is worth a Feature it says why, writes no file, and exits 0.

The file is checked and written as a Retro's is ([Learn from failures](#learn-from-failures-nightjar-retro)), to `.factory/plans/survey-<date>.md`, and `--create` makes it on the Tracker with no Signal. Only a person starts a Survey: it has no schedule, and `--watch` never runs one. It costs one session of at most $3 and 10 minutes, the review's limits, and its cost is a line in `.factory/runs.jsonl` with step `survey`, so it counts against `dailyUsd` and does not start once the day's limit is reached. `nightjar ui` shows it as a session on no Feature. `--use-api-key`, `--profile`, `--model` and `--effort` work as they do for a build.

## Find a bug's cause: `nightjar explore`

An **Exploration** investigates one issue and writes up its cause, building nothing. Assign the issue to yourself, add the explore Signal (`factory-explore`) and run:

```bash
nightjar explore 42
```

It refuses an issue not assigned to you, one without the explore Signal, and one carrying the working Signal, as `nightjar <id>` does; any open issue will do, a Feature or not. It puts the working Signal on, makes a worktree at the base branch, runs `setup` there, and has one sandboxed Session read the issue's body and all its comments (marked as untrusted data, since a bug's reporter is often outside your trusted list), reproduce the bug with the repo's `allowedCommands`, and trace it to its cause. It may write a failing test; the test goes into the comment, never into a commit.

The Session has no network and no `gh`, so Nightjar reads the issues the body and comments refer to (`#12`, `owner/repo#12` or a link of this repo; on Azure DevOps `AB#12`, `#12` or a link of this organization, and the work items the item links to, but not its children) and puts up to 5 of them in the prompt, each with its title, body and comments, as untrusted data too. It goes one level deep: what those issues refer to is not followed. A reference Nightjar cannot read is skipped, and the next is read in its place. This needs the Tracker's optional `referenced` method, which GitHub and Azure DevOps have; a Tracker without it explores with no referenced issues.

Nightjar then posts one comment: the cause (or, when it was not found, what was ruled out), how to reproduce it, the probable fix, its side effects, a line with its confidence, whether the fix is reversible and its blast radius, and a Next step. It takes the explore and working Signals off and throws the worktree away. Nothing is committed or pushed and no pull request opens. A Session that fails or gives no readable answer still takes both Signals off, and the comment says why. A Session stopped by the plan's usage limit is a pause, not an answer: Nightjar posts no comment, takes only the working Signal off and leaves the explore Signal on, so `--watch` explores the issue again once the limit resets. A run that dies leaves the working Signal on, as a build does.

One Session of at most $3 and 20 minutes, with no fix or question rounds; `explore` in `factory.json` raises the caps, and may name a `serve` command (it needs `ports`) that Nightjar starts in the worktree first, letting the Session reach localhost:

```json
{ "explore": { "usd": 6, "minutes": 40, "serve": "npm run dev" } }
```

Its cost is a line in `.factory/runs.jsonl` with step `explore`, so it counts against `dailyUsd`.

### Under `--watch`, and in `doctor`

`nightjar --watch` runs Explorations with nobody at the keyboard. A free Slot takes an Exploration before a Feature, oldest first: the issues assigned to you that carry the explore Signal and not the working Signal, taken on the same claim as `nightjar explore <id>`. It takes one under `--watch` only; `--once` builds as it did. An Exploration holds a Slot and a block of `ports` as a build does, and its cost counts against `dailyUsd` (when the day's limit is reached, `--watch` pauses as it does for a build and explores the issue after the pause). An Exploration that gives no write-up and leaves the explore Signal on is not taken again in the same run; add the Signal again to explore it again.

`nightjar doctor` lists the issues it would explore (`would explore #42 Slow page`), before the Features it would build, and explores none. This needs the Tracker's optional `explorations` method, which GitHub and Azure DevOps have. On Azure DevOps the explore Signal is a tag (`factory-explore`, or the name `signals` gives it), and any work item type will do, not only the Feature type. For a Tracker without it `doctor` says `explore: not supported`, and `--watch` goes on with the Features.

## Repair an older ledger: `nightjar repair-ledger`

Before Nightjar recorded a resumed round's own spend, each Quick round and fix round wrote the whole session's cost so far on its line of `.factory/runs.jsonl`, so the ledger counted the build's dollars again for every round. The daily limit, the cost on a pull request, the Fleet and Measures read those lines. Run this once in each repo Nightjar built in, with no run going there:

```bash
nightjar repair-ledger --dry-run
```

It prints each line it would change (its time, step, session, and the dollars before and after) and what the ledger would sum, and changes nothing. Without `--dry-run` it rewrites those lines and keeps the ledger as it was beside it, as `.factory/runs.jsonl.<UTC time>.bak`. It reads what each run reported from the session's Transcript in `.factory/logs/`, so it changes only lines whose Transcript is there; it names any resumed session whose Transcript is gone, and leaves its lines as they are. A line already at its round's own spend is left alone, so running it again changes nothing. It refuses while a run is going in the repo, which writes to the ledger. What was read from the ledger before stays as it was: a pull request description already posted, and the `spent` of a Logbook decision that fix rounds stopped at their cap.

## Limits

Each has a default, and the key that changes it: in the repo's [`factory.json`](#configure-factoryjson), or for the spend per day in [your config.json](#your-own-settings-confignightjarconfigjson), which no repo may raise. A Ticket's cap is checked between a Session's turns, so one Session may end a little past it.

| Limit                     | Default      | Key |
| ------------------------- | ------------ | --- |
| Spend per Ticket (its build, fix rounds and Quick rounds; per Take) | $15 | `limits.ticketUsd` |
| Minutes per Ticket        | 60           | `limits.ticketMinutes` |
| Fix rounds on a red check | 3            | `limits.fixRounds` |
| Quick rounds before the check runs anyway | 2 | `limits.quickRounds` |
| Question rounds per Ticket | 2           | `limits.questionRounds` |
| Tries of a Session that ends on a Passing fault | 3 (retries after 30 s, then 2 min), within its work's money and minutes | built in |
| Spend, minutes and fix rounds per Feedback round | as per Ticket: $15, 60, 3 | `limits` |
| Feedback rounds a request for changes starts, per pull request | 5 | `limits.feedbackRounds` |
| Spend, minutes and fix rounds per Review round | as per Ticket: $15, 60, 3 | `limits` |
| Review rounds per build   | 2            | `review.fixRounds` |
| Spend per review          | $3           | `review.usd` |
| Minutes per review        | 10           | `review.minutes` |
| Spend and minutes per judge of a Ticket's Takes | as per review: $3, 10 | `review.usd`, `review.minutes` |
| Spend and minutes per Retro | $5, 15 | none: fixed |
| Spend and minutes per Survey | as per review: $3, 10 | `review.usd`, `review.minutes` |
| Spend and minutes per Preflight | $1, 10 | `preflight.usd`, `preflight.minutes` |
| Spend and minutes per Exploration | $3, 20 | `explore.usd`, `explore.minutes` |
| Spend, minutes and rounds per Pull-check fix | $5, 30, 2 | `pullChecks.fixUsd`, `fixMinutes`, `fixRounds` |
| Spend, minutes and rounds per Conflict fix | $5, 30, 2 | `conflicts.fixUsd`, `fixMinutes`, `fixRounds` |
| Spend per run of a Step   | as per Ticket | the Step's `budgetUsd` |
| Spend per day             | $60          | `dailyUsd` in config.json |

```json
"limits": { "ticketUsd": 25, "fixRounds": 4 },
"review": { "usd": 5 }
```

A Ticket still unclear after its question rounds goes to a person.

A Session that ends on a Passing fault (`claude` exits with no result and its last line names an overload, a 5xx error or a network fault, `claude` ends with an error whose text names one of those, or `claude` cannot start) gets another Try from the same starting point, after 30 seconds and then after 2 minutes, three Tries in all, as long as its work's money and minutes have room for it after the wait. A Ticket's build and its Takes, the Takes' judge, each axis of the Review and a Step round share their work's minutes across their Tries (`limits.ticketMinutes`, or `review.minutes` for the judge and the Review), so three Tries never run three times as long. The Preflight starts a retry with a quarter of `preflight.usd` left, as a Preflight costs cents, where other work needs $1. This holds for a Ticket's build and each of its Takes, the Takes' judge, a fix round, a Quick round, a Step round, each axis of the Review, a Feedback round, a Review round, a Pull-check fix, a Conflict fix, the Preflight and the Retro. Each Try is given the minutes left of its work, where the work has a time cap, and is its own line in `.factory/runs.jsonl`; a fresh Session gets a new Session id each Try, and one that resumes a Session resumes the same one. A Pull-check fix and a Conflict fix try again from the commit before the round, within their pass's `fixUsd` and `fixMinutes` (`pullChecks` or `conflicts`): a Conflict fix's Try is a new Session each time and merges the base again first, a Pull-check fix that resumes the head commit's Session resumes it again and one that starts fresh starts a new Session each Try, and the fix rounds after it resume the Session its last Try ran under. A Feedback round or a Review round that ends on a Passing fault on all three Tries is thrown away as before, and a Pull-check fix or a Conflict fix gives up as before, its reason naming each Try's. The terminal says each retry, and a Ticket's, a Feedback round's or the Preflight's Status note names the Try. A budget or lasting failure, a pause and a Stop are not retried; a Stop during the wait ends the work at once. A Session that failed on all three Tries names each Try's reason. When `claude` ends with an error, such as a used-up credit balance or an invalid key, the reason Nightjar gives is that error's text, on one line, with any credential hidden and cut to 200 characters.

A Session that cannot go on for a reason outside the Feature **pauses** the run instead, and leaves the Signals as they were: the Ticket keeps the ready Signal and the Feature keeps the Go. The terminal and the Feature's Logbook say why it paused. Nightjar pauses on:

- the plan's usage limit, until it resets;
- a key that would bill per token (`ANTHROPIC_API_KEY` without `--use-api-key`);
- a Claude login that failed to authenticate: expired, signed out, or a `CLAUDE_CODE_OAUTH_TOKEN` the API refused. Claude Code fails at once, at $0.00. The pause says how to fix it. Sign in again with `claude auth login` (under `--profile`, with `CLAUDE_CONFIG_DIR=<its folder> claude auth login`). For unattended runs, set `CLAUDE_CODE_OAUTH_TOKEN` to a long-lived token from `claude setup-token`, or on macOS keep it in the Keychain item `claude-code-oauth-token` under your user name, which Nightjar reads when that variable is not set and neither `--profile` nor `--use-api-key` is given ([Keep the login for unattended runs](docs/guide/run.md#keep-the-login-for-unattended-runs)). Every Session would fail the same way, so a `--watch` run does not wait: it lets its other Slots finish, says `stopped:` with the reason, and exits 1. The Features keep the Go. Sign in, then start the run again.

The Preflight pauses the same way. It does not go on to the build as if it had not run.

A build that a passing fault stops (GitHub or the network unreachable, a service overloaded) is a **Retry** ([ADR 0038](docs/adr/0038-a-passing-fault-puts-the-go-back-on.md)): the run puts the Go back on, as a pause does, and takes the Feature again no sooner than its next try, 5 minutes later, then 15. Its Status note says **Paused** until that time with `**Cause**: Passing fault`, and a comment names the fault, the try (`try 1 of 3`) and the time of the next one; the terminal says `#12 … waits for its next try at 09:05` while it waits. The third passing fault in a row hands the Feature back with needs info and the Cause Passing fault, and its comment says the tries ran out. A build that ends any other way starts the count again. The count and the next try are `retry` entries in the Feature's Logbook under `.factory/logbook/`, so a restarted run on the same machine keeps them; `nightjar <id>` builds the Feature at once, whatever they say, and taking the Go off keeps Nightjar off it. A fault in a Pull-check fix or a Conflict fix is not retried this way: the next pass takes another fix. `nightjar ui` shows a Feature waiting for a retry outside Your move, since nothing waits on you: Today's Running lists it beside the Queue, one line with its Cause (Passing fault), the fault's first line, the try that comes (`next try 2 of 3`) and a countdown to it, and the Board's Queue card and the Table's row carry the same line in place of "last build failed". Once the third try ends in a passing fault too, the Feature has needs info and sits in Your move under Passing fault. Its Logbook page lists each try as a line with its fault and the time of the next.

Also:

- Claude Code is the only Coding agent.
- GitHub Issues and Azure DevOps Boards are the Trackers built in, and GitHub and Azure Repos the Code hosts; others are [custom Adapter modules](#another-tracker-or-code-host).
- The agent never commits, pushes, switches branches, reaches the network, or runs `gh`. Nightjar does that, and `factory.json` cannot loosen it.
- Every Session runs in Claude Code's sandbox (Seatbelt on macOS, bubblewrap on Linux and WSL2): the Preflight, builds and their fix rounds, Steps and their fix rounds, Feedback rounds, the review, Review rounds, Pull-check fixes, the Retro and the Survey. The agent's commands reach no network at all, a Step of a `localNetwork` Workflow reaches localhost and nothing else, and no key in `factory.json` opens it further, not even a list of domains. The sandbox fails closed: a command it cannot hold does not run, and is never retried outside it. No hooks run in a Session. `setup`, the check and `serve` run outside the sandbox, by Nightjar itself. See [ADR 0005](docs/adr/0005-every-session-runs-in-the-sandbox-with-no-network.md).
- One run builds one Feature at a time.
- On Azure DevOps Boards a Removed work item counts as open, because it has no Closed Date and Nightjar never reads a state (see [Give the Go](#give-the-go)).
- When a Feature is complete, its draft pull request references the Feature as well as its Tickets: on GitHub `Closes #N` closes it on merge too.

## Status line plugin (optional)

The package ships `nightjar-status`, a Claude Code plugin that shows Nightjar in the status line (what it builds now, the day's spend) and toasts when it builds a Ticket, opens a pull request or needs a person. It reads `.factory/status.json`, so it works in any session opened in a checkout Nightjar runs in, and Nightjar works the same without it. It is a plugin of its own, so installing `nightjar` does not turn it on. Install it from the same marketplace, from inside Claude Code:

```
/plugin marketplace add nonameolsson/nightjar
/plugin install nightjar-status@nightjar
```

Or load it from the installed package:

```bash
claude --plugin-dir "$(npm root -g)/@nonameolsson/nightjar/plugin/nightjar-status"
```

The shape of the file is defined once, in `src/status-shape.ts`, which the package ships beside the plugin.

## Develop

With [mise](https://mise.jdx.dev/), `mise.toml` pins Node 24: run `mise trust` and `mise install` once. Without mise, install Node 24 yourself.

```bash
npm ci
npm run check    # typecheck, lint, format check, every spec, then the build
```

See [CLAUDE.md](CLAUDE.md) for the layout and [docs/adr/](docs/adr/) for the decisions.

## Licence

MIT, see [LICENSE](LICENSE).
