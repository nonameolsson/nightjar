# Install

Get your machine ready and install Nightjar once. It takes a few minutes.

## What you need

- macOS, Linux or WSL2, with Node 24 and git.
- `gh` (GitHub) or `az` (Azure DevOps), signed in.
- `claude` (Claude Code), signed in.

`nightjar init` checks the rest. Every requirement, with the platforms Nightjar runs on and what each Tracker's sign-in needs, is in the README's [Platforms and requirements](../../README.md#platforms-and-requirements).

## Steps

1. Install Nightjar globally:

   ```bash
   npm i -g @nonameolsson/nightjar
   ```

2. Check that it runs:

   ```bash
   nightjar --version
   ```

Not sure which install fits? [Which install](#which-install) below says. That's it otherwise: Nightjar is a tool on your machine, like `gh` or `claude`. Installing it changes nothing in your repo; `nightjar init` does that, in the next step.

## Which install

Nightjar needs Node, but the repo it builds need not be a Node project. It is a tool you run on a machine, like `gh` or `claude`: it works in worktrees outside your checkout and uses that machine's logins. Only `factory.json` belongs to the repo.

| You are…                                                              | Install                         |
| --------------------------------------------------------------------- | ------------------------------- |
| Running it yourself, on any repo (the usual case)                     | Globally, once for your user    |
| Trying it, or running it now and then                                 | Not at all: use `npx`           |
| In a Node repo where everyone, or CI, must run the same version       | Pin it as a dev dependency      |

**Globally** keeps `package.json` and `node_modules` out of the repo, so it works the same for a Python, Go or Node project: that is the steps above.

**With `npx`**, nothing is installed; each command fetches the package:

```bash
npx @nonameolsson/nightjar init
```

The guide writes its commands as `nightjar …`; with `npx`, put `npx @nonameolsson/nightjar` in its place.

**As a dev dependency**, the version is locked with the repo, so a team and CI all run the same one. Use it in a repo that is a Node project already, and run it as `npx nightjar …`:

```bash
npm i -D @nonameolsson/nightjar
```

Whichever you pick, commit `factory.json`, with `.factory/` in `.gitignore` (`init` adds it when run on a terminal).

**From a tarball**, built from a clone of this repo:

```bash
npm ci
npm pack
```

`npm pack` builds `dist/` first and writes `nonameolsson-nightjar-<version>.tgz`. Install that file the same way:

```bash
npm i -g /path/to/nonameolsson-nightjar-0.0.0.tgz
```

## In Claude Code

Prefer to stay in Claude Code? Install the plugin and let it walk you through setup:

```
/plugin marketplace add nonameolsson/nightjar
/plugin install nightjar@nightjar
/nightjar:setup
```

`/nightjar:setup` drives `nightjar init`, `create`, `doctor` and `--once`, and never gives the Go itself ([The Nightjar skills](write-a-feature.md#the-nightjar-skills)).

## What `init` adds to your repo

- `factory.json`, and `.factory/` in your `.gitignore`.
- **A short Nightjar section in your agent file** (`AGENTS.md` or `CLAUDE.md`), so your agents file work the way Nightjar needs. It shows you the section and asks first. [The agent file](init.md#the-agent-file).
- **An offer of the Nightjar skills**, copied into `.claude/skills` on a yes. [The Nightjar skills](write-a-feature.md#the-nightjar-skills).

## What you'll see

`nightjar --version` prints a version number. If something on the list above is missing, the next step, `nightjar init`, tells you what and how to fix it before it writes anything.

Next: [Your first Feature](first-feature.md). Stuck? See [Troubleshooting](troubleshooting.md).
