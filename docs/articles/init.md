# `nightjar init` in full

Every question `init` asks, every file it writes and every flag it takes. To see it once, start with [Your first Feature](first-feature.md), which walks through it on a small example.

In the repo you want built, run:

```bash
nightjar init
```

## Before it asks anything

Before it asks or writes anything, `init` checks this machine with `doctor`'s own checks: the platform, the sandbox, Node, `ANTHROPIC_API_KEY` without `--use-api-key`, a git checkout with an `origin`, `claude` installed and signed in, and the logins of the Tracker and Code host that your flags and `origin` name (with answers piped in, a GitHub `origin` only). It lists every check that fails with how to fix it, writes nothing and exits 2. When your answers choose the Tracker and Code host, it checks their logins too, before it writes.

## The tour

**On a terminal**, in a repo with no `factory.json` and an `origin` on GitHub or Azure DevOps, `init` runs the tour: the setup, a first Feature, its build and a recap. It does not run with [`--yes`](reference/cli.md#nightjar-init), with [`--no-tour`](reference/cli.md#nightjar-init), with answers piped in, or when `factory.json` is already there; those behave as described below. It starts by guessing the setup: the Tracker and Code host on the repo `origin` names (GitHub Issues and GitHub, or Azure DevOps Boards and Azure Repos), the check command the repo names, and the commands the Coding agent may run. It asks for the check command only when the repo names none or several.

It also proposes a `setup` command, the install the repo's lockfile names (`npm ci`, `pnpm install --frozen-lockfile`, `yarn install --frozen-lockfile`, `bun install --frozen-lockfile`); [`--setup CMD`](reference/cli.md#nightjar-init) sets it, and [`--setup none`](reference/cli.md#nightjar-init) writes none. After it writes `factory.json`, `init` runs the setup once on the checkout, shows its output, then runs the check; a failed setup skips the check. In a repo with a Prettier config, `init` also runs the repo's installed Prettier on the `factory.json` it writes (never one fetched with `npx`); without it installed, it says to run `prettier --write factory.json`. When the check fails on this checkout, `init` prints the last 30 lines of its output.

## An Azure DevOps `origin`

An Azure DevOps `origin` is any of `https://dev.azure.com/<org>/<project>/_git/<repo>`, `git@ssh.dev.azure.com:v3/<org>/<project>/<repo>`, `<org>@vs-ssh.visualstudio.com:v3/<org>/<project>/<repo>` and `https://<org>.visualstudio.com/<project>/_git/<repo>`. It gives the organization, project and repo. Once the sign-in is checked, `init` reads the project's process and takes the work item types of a Feature and a Ticket from it, or from the system process it inherits from, and always writes both:

| Process | Feature | Ticket               |
| ------- | ------- | -------------------- |
| Agile   | Feature | User Story           |
| Scrum   | Feature | Product Backlog Item |
| Basic   | Epic    | Issue                |
| CMMI    | Feature | Requirement          |

For any other process, or one it cannot read, it says so and asks for the two types; under [`--yes`](reference/cli.md#nightjar-init) it stops, naming [`--tracker-feature-type`](reference/cli.md#nightjar-init) and [`--tracker-ticket-type`](reference/cli.md#nightjar-init). A flag wins over what `origin` or the process says. A flag that pairs one of the two with another service leaves the types as asked below. Answers piped in take nothing from an Azure DevOps `origin`.

## The summary

One summary shows the guesses, the files it will write, the Signal labels and the mark's label it will create and the logins it checked, and asks one yes or no. On no it asks each question below, with the guesses as the defaults. With another `origin`, or flags that name a pair other than the one `origin`'s service gives, it asks the questions straight away, then shows the same summary. On yes it writes `factory.json` and adds `.factory/` to `.gitignore` (creating the file when there is none), unless that already ignores it. It never commits.

## The first Feature and its build

On a terminal, once a new setup is written and every check passes, `init` asks for one sentence and offers one that Enter takes: "Add a short 'Built with Nightjar' note to the README", or "Create a README with one line about this repo" where the root has no README. From it comes a Feature titled by the sentence, with the sentence as its spec, and one Ticket with the sentence as its body and acceptance criteria of the sentence and "the check passes". `init` shows both and asks yes or no. On yes it makes them as [`nightjar create`](write-a-feature.md) does: the Feature with no Signal, the Ticket ready. On no it makes nothing on the Tracker. Where the Tracker cannot make Features, such as Azure DevOps Boards without a `ticketType`, it says why and makes none.

Once the Feature is made, `init` gives its link and asks you to assign it to yourself and add the Go ([`factory-go`](reference/signals.md#factory-go), or the name `signals` gives it) on the Tracker; it never does either itself. It says the build takes a few minutes, bills your Claude plan, and works in a worktree of its own outside your checkout. Then it reads the Feature every few seconds, with no timeout, until it is assigned to you and carries the Go. It says once if the Go is there but the Feature is not assigned to you, and once if the Go is on the Ticket instead of the Feature. Ctrl-C while it waits ends it with exit 0, and the Feature stays as it is: add the Go and run [`nightjar --once`](reference/cli.md#nightjar-build) later.

Once it sees the Go, `init` builds the Feature exactly as [`nightjar build FEATURE`](run.md) does, in the same live view, and the recap opens with the link to the draft pull request. If the build hands the Ticket back instead, `init` prints the Next step Nightjar posted on it and how to give the Go again, and does not try again. [`--no-tour`](reference/cli.md#nightjar-init) stops `init` once the files are written and the setup is checked, with no first Feature; piped answers, [`--yes`](reference/cli.md#nightjar-init), `--dry-run` and a `factory.json` that is already there make none either.

## The questions

Otherwise, with answers piped in, or to change a guess, it asks for:

- the Tracker: `github`, `azure-devops` or `module` (your own, see [Another Tracker or Code host](another-tracker.md)), and what that one needs: the `owner/name` repo on GitHub (it offers the one `origin` names), the organization, project and Feature type on Azure DevOps (and the type of a Ticket, which [`nightjar create`](reference/cli.md#nightjar-create) needs), or the module's path;
- the Code host, the same way (on Azure Repos: organization, project and repo);
- the **check command**: it offers what the repo names (a `Makefile` or `justfile` target, a `package.json` script run by the package manager its lockfile names, `pyproject.toml`, `Cargo.toml`, `go.mod`, `mise.toml`, `deno.json`, a workflow under `.github/workflows/`, a `*.test.sh`), as a numbered list when there are several, and asks for one when it finds none. It warns about a check that can never fail, such as `true`;
- the commands the Coding agent may run, which it offers as the check command and the test, lint and build commands it found.

Each question prints a line of help, and `?` prints more. With answers piped in or under [`--yes`](reference/cli.md#nightjar-init), before it writes, `init` shows the `factory.json` it will write, the Signal labels and the mark's label it will create and the logins it will check, and asks to go on; on no it writes nothing. Then it writes `factory.json` ([`factory.json`](configure.md)), which you commit, names the optional settings it left out, and:

- **on GitHub** creates the Signal labels ([`factory-go`](reference/signals.md#factory-go), [`ready-for-agent`](reference/signals.md#ready-for-agent), [`agent-working`](reference/signals.md#agent-working), [`needs-info`](reference/signals.md#needs-info), [`ready-for-human`](reference/signals.md#ready-for-human), [`factory-explore`](reference/signals.md#factory-explore), or the names `factory.json` gives them), and the label of the [Nightjar mark](configure.md#mark-the-nightjar-mark), leaving any that exist as they are, colour and description too. A run creates none: GitHub keeps labels per repo, so run `init` in each repo that holds Features. Run in another repo of the owner of a Home repo whose [`tracker.reach`](reference/factory-json.md#trackerreach) is `"owner"` ([One run for every repo of an owner](many-repos.md#one-run-for-every-repo-of-an-owner-github)), while that Home repo's run is building on this machine, it creates them under the Home repo's Signal names and mark, read from the Home repo's committed `factory.json`, and says so; it warns when this repo's own `factory.json` names other Signals, which a run would hand a Feature back for;
- **on Azure DevOps** says tags appear on first use, so there is nothing to create, for the Signals or the mark;
- lists every check `doctor` makes, now with that file, so commit signing, Workflows and Sources are checked too;
- runs the check once on this checkout and says whether it passes: one that fails now will stop every Ticket.

## The agent file

When `init` writes a new `factory.json`, it also appends a short Nightjar section to the repo's agent instruction file, so an agent that files work there files it the way Nightjar needs: the existing `AGENTS.md`, else the existing `CLAUDE.md`, else a new `AGENTS.md`. The section says to file work with [`nightjar create`](reference/cli.md#nightjar-create) (dry run first) or the `feature` skill, to give every Ticket an `Acceptance criteria` checklist, that a small job may be a Lone issue, that a sub-issue (on Azure DevOps, a child work item) is its Feature's Ticket and builds only with that Feature's Go, so work meant to build on its own is linked with a blocking link or a mention instead, never to add Signals by hand, that the person gives the Go, never the agent, and how to work on a draft Nightjar opened: answer the Review with a Choice letter rather than a plain comment, and check the draft's checks and conflicts before the Go. It is written from the settings `init` just wrote, so it names the ready and Go Signals your `signals` set, says tags on Azure DevOps, and names the `ticketType` there. When the `nightjar` that runs `init` is installed in the repo's own `node_modules` (a dev dependency), the section writes its commands as `npx nightjar create` and `npx nightjar init --skills`, as a dev dependency puts no `nightjar` on your `PATH`; any other install writes `nightjar …`.

It is appended after your own text, which stays as it is, between a begin marker, `<!-- nightjar:begin release=0.10.6 hash=1a2b3c4d5e6f -->`, and `<!-- nightjar:end -->`. The marker records the release of Nightjar that wrote the section and a hash of the text between the markers, which is how a later run tells an untouched section from one you edited ([Update the section](#update-the-section)). A later run that writes a new `factory.json` finds the markers and adds nothing, and a file with a `Nightjar` heading of its own is left alone, with a line saying so. On a terminal, `init` shows the file and the section before it writes anything and asks `Add this section to AGENTS.md?`: a no leaves the agent file as it is, and `factory.json`, `.gitignore`, the Signal labels and the mark's label are set up all the same. Piped answers and `--yes` ask nothing and add the section. `--dry-run` names the file and prints the section it would add, and writes nothing. A `factory.json` that is there already adds no section to the agent file, but may update one an older release wrote ([Update the section](#update-the-section)).

To decline, answer no at the prompt; under [`--yes`](reference/cli.md#nightjar-init) or piped answers, delete the section afterwards (or the file, if `init` made it), as no flag turns it off. Edit the section freely: the markers keep it found, and a later run never rewrites an edited section. The tour also offers the Nightjar skills ([The Nightjar skills](write-a-feature.md#the-nightjar-skills)); decline that with no at its question. The text is `templates/agent-section.md`; the rules it states are in [the Ticket contract](../ticket-contract.md).

### Update the section

A newer release may say more than the one that wrote your section. To bring it up to date, run [`nightjar init`](reference/cli.md#nightjar-init) again in the repo, and [`nightjar init --dry-run`](reference/cli.md#nightjar-init) first to see what it would do. Over a `factory.json` that is there, `init` reads the begin marker of the section:

- **Untouched** (the text between the markers still matches its hash): `init` shows the lines that change, marked `+` and `-`, then rewrites the section to the current text and the release it now records. Your own text around it stays as it is. On a terminal it asks `Update the Nightjar section in AGENTS.md?` first; a no leaves the file as it is. Piped answers and [`--yes`](reference/cli.md#nightjar-init) ask nothing and update it.
- **Edited** (the text no longer matches): `init` leaves the file alone, says so, and tells you how to update it by hand. [`nightjar init --dry-run`](reference/cli.md#nightjar-init) prints the current section: replace everything from your begin marker to the end marker with it, marker lines included, and the section is untouched and current again. A section you edited that its own release wrote is left without a line, as it is not out of date.
- **No release or hash in the marker** (`<!-- nightjar:begin -->`, as a release before this one wrote it): `init` cannot tell whether you edited it, so it leaves it and says how to update it by hand, as for an edited one. Replacing it once puts the release and hash in the marker, and later updates need no hand.
- **No end marker** (`<!-- nightjar:end -->` is gone): `init` cannot tell where the section ends, so it leaves it and says so. Replace the section, from the begin marker to where it ends, with the current section.
- **Written by a newer release** than the one you run: `init` leaves it as it is, so an older Nightjar never drops what a newer one added.

`init` looks for the section in whichever of `AGENTS.md` and `CLAUDE.md` holds the begin marker, so a section in `CLAUDE.md` is still found after you add an `AGENTS.md`.

[`nightjar doctor`](reference/cli.md#nightjar-doctor) lists the same as one line, `agent file`: `ok` for a section written by this release or a newer one, and a `warn` when an older release wrote it, saying whether it is untouched (run [`nightjar init`](reference/cli.md#nightjar-init)) or edited since (update it by hand). The section is never rewritten by any other command, and no build reads it.

## The recap

`init` ends with a recap of how to go on: commit `factory.json` and `.gitignore`, write Features and give each the Go, then [`nightjar --watch`](reference/cli.md#nightjar-build), [`nightjar ui`](reference/cli.md#nightjar-ui) and [`nightjar doctor`](reference/cli.md#nightjar-doctor).

On GitHub, when no [Nightjar App](nightjar-app.md) is set up, a setup whose checks all pass also offers [`nightjar app`](reference/cli.md#nightjar-app), just before the tour or the recap: Nightjar then acts on GitHub through the App rather than as you, so GitHub notifies you of its drafts and you can approve them.

## Without a terminal, or as a script

Without a terminal it reads its answers from standard input, line by line, so a script can pipe them in; piped answers and [`--yes`](reference/cli.md#nightjar-init) leave `.gitignore` alone, and `init` says to add `.factory/` to it. A script or an agent can instead give the answers as flags, and [`--yes`](reference/cli.md#nightjar-init) takes every default and asks nothing:

```bash
nightjar init --yes --check 'make check'
# only where origin does not already say it is on Azure DevOps
nightjar init --yes --check 'make check' --tracker azure-devops --tracker-organization contoso \
  --tracker-project Fabrikam --code-host-repo fabrikam-app
```

Each answer has its flag: [`--check`](reference/cli.md#nightjar-init), [`--allowed-commands`](reference/cli.md#nightjar-init) (comma separated, or `none`), [`--tracker`](reference/cli.md#nightjar-init) and [`--code-host`](reference/cli.md#nightjar-init) (the type), and a field of either, as `--tracker-` or `--code-host-` then the field: `repo`, `organization`, `project`, `path`, and on the Tracker `feature-type` and `ticket-type`. Under [`--yes`](reference/cli.md#nightjar-init), a value with no default and no flag stops `init` before it writes anything, naming the flag to pass.

## When `factory.json` is already there

If `factory.json` is already there, `init` checks the machine first, with the logins that file names, then keeps it, asks nothing, does not run your check command, and only creates the labels, lists the checks and prints the recap: run it that way when you join a repo that has one ([Join a repo that uses Nightjar](joining.md)).

## See it first: `--dry-run`

[`nightjar init --dry-run`](reference/cli.md#nightjar-init) shows the setup first. It checks the machine, then prints the Tracker and Code host, the check command, the commands the Coding agent may run, the `factory.json` and `.gitignore` line it would write, the Signal labels and the mark's label it would create and the logins it checked. It asks nothing, writes and creates nothing, and does not run your check command. It takes [`--yes`](reference/cli.md#nightjar-init) and every flag above, and answers as [`--yes`](reference/cli.md#nightjar-init) would, so what it shows with those flags is what `init --yes` with them does. A value with no default and no flag shows as `<missing>`, is named with the flag to pass, and the rest is still shown; while one the Tracker or Code host needs is missing, their logins are not checked. It exits 0, or 2 when a check fails or a flag's value is refused. At a terminal and without [`--yes`](reference/cli.md#nightjar-init), it also shows the `.gitignore` line that run would add.

Next: [Write a Feature](write-a-feature.md)
