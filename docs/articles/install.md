# Install

Get your machine ready and install Nightjar once. It takes a few minutes.

## What you need

- macOS, Linux or WSL2, with Node 24 and git.
- `gh` (GitHub) or `az` (Azure DevOps), signed in.
- `claude` (Claude Code), signed in.

[`nightjar init`](reference/cli.md#nightjar-init) checks the rest. Every requirement, with the platforms Nightjar runs on and what each Tracker's sign-in needs, is in the README's [Platforms and requirements](../../README.md#platforms-and-requirements).

## Steps

1. Install Nightjar globally:

   ```bash
   npm i -g @nonameolsson/nightjar
   ```

2. Check that it runs:

   ```bash
   nightjar --version
   ```

Not sure which install fits? [Which install](#which-install) below says. That's it otherwise: Nightjar is a tool on your machine, like `gh` or `claude`. Installing it changes nothing in your repo; [`nightjar init`](reference/cli.md#nightjar-init) does that, in the next step.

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

The plugin, its skills and its MCP server work with this install too. `npx --no-install nightjar` finds `node_modules/.bin` and never downloads anything ([In Claude Code](#in-claude-code)).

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

```text
/plugin marketplace add nonameolsson/nightjar
/plugin install nightjar@nightjar
/nightjar:setup
```

Start a new Claude Code session after `/plugin install`: the plugin's skills and its MCP server load when a session starts, not in the one that installed it.

`/nightjar:setup` drives [`nightjar init`](reference/cli.md#nightjar-init), `create`, `doctor` and [`--once`](reference/cli.md#nightjar-build), and never gives the Go itself ([The Nightjar skills](write-a-feature.md#the-nightjar-skills)).

The plugin works with a global install and with a dev dependency, so a repo that has `@nonameolsson/nightjar` in `node_modules` needs no global one. The skills run `nightjar` when `command -v nightjar` finds it, and `npx --no-install nightjar` when it does not. The MCP server always starts as `npx --no-install nightjar mcp`, which runs the copy in the repo's `node_modules` when there is one, even with a global install too, and the global one otherwise. In a repo with a dev dependency, run the CLI yourself as `npx nightjar …`.

To install it for this repo, so the install is recorded in the repo's `.claude/settings.json` for everyone who uses it, run this in a terminal, in the repo:

```bash
claude plugin install nightjar@nightjar --scope project
```

`--scope` takes `user`, `project` or `local`; `user` is the default. A teammate must have the `nightjar` marketplace too. Add it to the project's `.claude/settings.json` under `extraKnownMarketplaces`, and Claude Code offers it when they trust the folder:

```json not factory.json: Claude Code's .claude/settings.json
{
  "extraKnownMarketplaces": {
    "nightjar": {
      "source": { "source": "github", "repo": "nonameolsson/nightjar" }
    }
  }
}
```

## In a Claude Code cloud session

A cloud session at claude.ai/code runs in a fresh Linux container, which has no `bubblewrap` or `socat`, so Nightjar refuses to build there until they are installed. An environment's setup script installs them each time a session starts: open the cloud environment menu in the session's title bar, pick your environment, then Edit, and put the install in **Setup script**. It runs as root, one folder above your checkout:

```bash
apt-get update -qq && apt-get install -y -qq bubblewrap socat
```

To work on Nightjar itself, run this repo's [`scripts/cloud-setup.sh`](../../scripts/cloud-setup.sh) instead: it installs those two, Node 24 and the checkout's dependencies, and skips each step already done.

```bash
if [ -d nightjar ]; then bash nightjar/scripts/cloud-setup.sh; fi
```

The setup script runs only when a session's container is built fresh, so a change to it reaches your next new session, not the one open now. [`nightjar doctor`](reference/cli.md#nightjar-doctor) then passes its `sandbox` line.

## What `init` adds to your repo

- `factory.json`, and `.factory/` in your `.gitignore`.
- **A short Nightjar section in your agent file** (`AGENTS.md` or `CLAUDE.md`), so your agents file work the way Nightjar needs. It shows you the section and asks first. [The agent file](init.md#the-agent-file).
- **An offer of the Nightjar skills**, copied into `.claude/skills` on a yes. [The Nightjar skills](write-a-feature.md#the-nightjar-skills).

## What you'll see

[`nightjar --version`](reference/cli.md#nightjar---help) prints a version number. If something on the list above is missing, the next step, [`nightjar init`](reference/cli.md#nightjar-init), tells you what and how to fix it before it writes anything.

Next: [Your first Feature](first-feature.md). Stuck? See [Troubleshooting](troubleshooting.md).
