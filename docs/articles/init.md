# `nightjar init` in full

What `init` asks, what it writes, and how to script it. To see it once on a small example, start with [Your first Feature](first-feature.md).

In the repo you want built, run:

```bash
nightjar init
```

It checks your machine and your sign-ins first. If something is missing, it says how to fix it, writes nothing and exits 2. It never commits.

## See it first: `--dry-run`

```bash
nightjar init --dry-run
```

This prints the setup `init` guesses, the files it would write and the labels it would create. It asks nothing, changes nothing and does not run your check. A value it cannot guess shows as `<missing>`, with the flag that sets it.

## What it asks

On a terminal, `init` guesses the setup from your `origin` and your repo's files. It shows one summary and asks one yes or no. Answer no to go through the questions one by one, with the guesses as defaults. Type `?` at a question for more help.

| Question | What it offers |
| --- | --- |
| Tracker | GitHub Issues or Azure DevOps Boards, from `origin`; or [a module of your own](another-tracker.md) |
| Code host | GitHub or Azure Repos, from `origin`; or a module |
| Check command | What your repo names: a `package.json` script, a `Makefile` target, a CI workflow and others |
| Setup command | The install your Node or Python files name, such as `npm ci` or `uv sync`, joined with `&&` for both |
| Quick check | Your `format` script, then your typecheck and lint scripts |
| Commands the Coding agent may run | The check, plus the test, lint and build commands it found |

`init` offers `format` only when your repo can also check the format: a `format:check` script in `package.json`, or a `format-check` target in a `Makefile` or `justfile`. Why a formatter helps: [`quickCheck`: a fast check first](configure.md#quickcheck-a-fast-check-first).

`init` offers no Python install when only `pyproject.toml` names your dependencies. The command for that, `pip install -e .`, points the Python environment at one worktree, so two Features that share it could test each other's code. If each worktree has its own environment, set the command with [`--setup`](reference/cli.md#nightjar-init).

It asks for the check command even before the summary when your repo names none, or several. What each answer means is in [Change `factory.json`](configure.md).

## What it writes

- **`factory.json`**, which you commit. In a repo with Prettier installed, `init` formats it.
- **`.factory/` in `.gitignore`**, when run on a terminal. Otherwise it tells you to add the line.
- **A Nightjar section in your agent file**, after asking ([The agent file](#the-agent-file)).
- **The Signal labels and the [Nightjar mark](configure.md#mark-the-nightjar-mark)'s label**, on GitHub. Labels that exist stay as they are.

  GitHub keeps labels per repo, so run `init` in each repo that holds Features. Azure DevOps uses tags, which need no setup.

Then `init` runs the setup command and your check once on this checkout. If the check fails, it prints the last 30 lines. Fix that before you build: a check that fails now stops every Ticket.

On GitHub, a setup that passes also offers the [Nightjar App](nightjar-app.md), so that Nightjar's comments and drafts do not come from your own login.

## The first Feature

On a terminal, a new setup goes on to build one small Feature with you. [Your first Feature](first-feature.md) shows each step. First, `init` offers to copy [the Nightjar skills](write-a-feature.md#the-nightjar-skills).

`init` makes the Feature, then waits until you assign it to yourself and give it the Go. It never does either for you. Ctrl-C ends the wait and loses nothing: give the Go later and run [`nightjar --once`](reference/cli.md#nightjar-build).

To stop once the setup is written, pass [`--no-tour`](reference/cli.md#nightjar-init).

## The agent file

`init` adds a short Nightjar section to your `AGENTS.md`, else your `CLAUDE.md`, else a new `AGENTS.md`. It tells agents that work in your repo:

- to file work with [`nightjar create`](reference/cli.md#nightjar-create) or the `feature` skill;
- to give every Ticket acceptance criteria;
- to leave the Signals and the Go to a person;
- how to answer the Review on a draft.

Your own text stays as it is. `init` shows the section and asks before it adds it. With [`--yes`](reference/cli.md#nightjar-init) or piped answers it adds the section without asking, so delete it afterwards if you don't want it. A file that already has a `Nightjar` heading is left alone.

You may edit the section. Keep the two marker comments around it, `<!-- nightjar:begin … -->` and `<!-- nightjar:end -->`: they are how `init` finds it again. An edited section is never rewritten.

### Update the section

A newer release may have more to say. [`nightjar doctor`](reference/cli.md#nightjar-doctor) warns on its `agent file` line when an older release wrote your section. To update it, run [`nightjar upgrade`](reference/cli.md#nightjar-upgrade), which also updates your copied skills ([Upgrade Nightjar](upgrade.md)). Running [`nightjar init`](reference/cli.md#nightjar-init) again updates the section too:

- **You never edited it:** `init` shows the lines that change, asks, and rewrites the section.
- **You edited it:** `init` leaves it and says how to update it by hand. See [The Nightjar section in your agent file is out of date](troubleshooting.md#the-nightjar-section-in-your-agent-file-is-out-of-date).

## As a script

Pass [`--yes`](reference/cli.md#nightjar-init) to take every default and ask nothing. Each answer has [a flag](reference/cli.md#nightjar-init):

```bash
nightjar init --yes --check 'make check'
```

When a value has no default and no flag, `init` writes nothing and names the flag to pass. Run [`nightjar init --dry-run`](reference/cli.md#nightjar-init) with the same flags first to see what it will do.

When `origin` does not say that the work is on Azure DevOps, name the Tracker yourself:

```bash
nightjar init --yes --check 'make check' --tracker azure-devops --tracker-organization contoso \
  --tracker-project Fabrikam --code-host-repo fabrikam-app
```

Without a terminal and without [`--yes`](reference/cli.md#nightjar-init), `init` reads its answers from standard input, one per line.

## An Azure DevOps `origin`

`init` reads the organization, project and repo from `origin`, over HTTPS or SSH, on `dev.azure.com` or `visualstudio.com`. It then reads your project's process to choose the work item types:

| Process | Feature | Ticket               |
| ------- | ------- | -------------------- |
| Agile   | Feature | User Story           |
| Scrum   | Feature | Product Backlog Item |
| Basic   | Epic    | Issue                |
| CMMI    | Feature | Requirement          |

For any other process, it asks for the two types. With [`--yes`](reference/cli.md#nightjar-init), pass [`--tracker-feature-type`](reference/cli.md#nightjar-init) and [`--tracker-ticket-type`](reference/cli.md#nightjar-init). A flag always wins over what `init` reads. Piped answers take nothing from an Azure DevOps `origin`, so give each one.

## When `factory.json` is already there

`init` keeps the file and asks nothing about the setup. It checks your machine and sign-ins against the file, creates missing labels, and may [update the agent file's section](#update-the-section). It does not run your check. Run it this way when you [join a repo that uses Nightjar](joining.md).

Next: [Write a Feature](write-a-feature.md)
