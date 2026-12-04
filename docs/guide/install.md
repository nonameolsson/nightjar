# Install

Get your machine ready and install Nightjar once.

## What you need

- **macOS, Linux, or WSL2 on Windows.** Native Windows and WSL1 are not supported.
- **On Linux and WSL2 only:** `bubblewrap` and `socat`, which Claude Code's sandbox needs:

  ```bash
  sudo apt-get install bubblewrap socat   # Debian, Ubuntu
  sudo dnf install bubblewrap socat       # Fedora
  ```

- **Node 24** or later. Your repo does not need to be a Node project.
- **git**, and a checkout of the repo you want built.
- **Claude Code** (`claude`), signed in. Nightjar bills your Claude plan.
- **A sign-in to your Tracker and Code host:**
  - GitHub: [`gh`](https://cli.github.com/), signed in with `gh auth login`.
  - Azure DevOps: the [Azure CLI](https://learn.microsoft.com/cli/azure/), signed in with `az login`.

> **Heads up:** if `ANTHROPIC_API_KEY` is set in your shell, Nightjar refuses to start, so you are never billed by surprise. Unset it, or pass `--use-api-key` if you do want to pay through the API.

## Steps

1. Install Nightjar globally:

   ```bash
   npm i -g @nonameolsson/nightjar
   ```

2. Check that it runs:

   ```bash
   nightjar --version
   ```

That's it. Nightjar is a tool on your machine, like `gh` or `claude`. Installing it changes nothing in your repo; `nightjar init` does that, in the next step.

## What `init` adds to your repo

- `factory.json`, and `.factory/` in your `.gitignore`.
- **A short Nightjar section in your agent file.** When `init` writes a new `factory.json`, it appends the section to your `AGENTS.md` (else your `CLAUDE.md`, else a new `AGENTS.md`), so any agent that files work in your repo files it the way Nightjar needs. At a terminal it shows you the section first and asks; say no and the file stays as it is. You can edit or delete the section afterwards: a later `init` leaves your edits alone. See [the Ticket contract](../ticket-contract.md) for the rules the section states.
- **An offer of the Nightjar skills.** At a terminal, `init` asks once whether to copy the `nightjar-feature` and `nightjar-setup` skills into `.claude/skills`. Say no and `.claude/skills` is untouched; a skill already there is kept as it is. `nightjar init --skills` does the same copy on its own.

## Other ways to install

- **Just trying it?** Skip the install and put `npx @nonameolsson/nightjar` wherever this guide says `nightjar`.
- **A Node repo where everyone must run the same version?** Add it as a dev dependency with `npm i -D @nonameolsson/nightjar` and run `npx nightjar`.
- **Prefer to stay in Claude Code?** Install the plugin and let it walk you through setup:

  ```
  /plugin marketplace add nonameolsson/nightjar
  /plugin install nightjar@nightjar
  /nightjar:setup
  ```

## What you'll see

`nightjar --version` prints a version number. If something on the list above is missing, the next step, `nightjar init`, tells you what and how to fix it before it writes anything.

More detail: [README: Platforms and requirements](../../README.md#platforms-and-requirements) and [README: Install](../../README.md#install).

Next: [Your first Feature](first-feature.md)
