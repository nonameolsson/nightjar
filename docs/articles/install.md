# Install

Get your machine ready and install Nightjar once. It takes a few minutes.

## What you need

- macOS, Linux or WSL2, with Node 24 and git.
- `gh` (GitHub) or `az` (Azure DevOps), signed in.
- `claude` (Claude Code), signed in.
- On Linux and WSL2, `bubblewrap` and `socat`, which the sandbox needs.

On Debian or Ubuntu, install the two with:

```bash
sudo apt-get install bubblewrap socat
```

On Fedora:

```bash
sudo dnf install bubblewrap socat
```

The details are in the README's [Platforms and requirements](../../README.md#platforms-and-requirements).

## Steps

1. Install Nightjar globally:

   ```bash
   npm i -g @nonameolsson/nightjar
   ```

2. Check that it prints a version number:

   ```bash
   nightjar --version
   ```

This changes nothing in your repo. [`nightjar init`](reference/cli.md#nightjar-init) does that next, and checks the rest of your machine before it writes anything.

Now pick your first run:

- On GitHub: [Your first Feature](first-feature.md).
- On Azure DevOps: [Your first Feature on Azure DevOps](azure-devops.md).
- Without leaving Claude Code: [Your first Feature from Claude Code](claude-code.md).

## Which install

Nightjar needs Node, but the repo it builds can be in any language. Only `factory.json` belongs to the repo.

| You are…                                                        | Install                      |
| --------------------------------------------------------------- | ---------------------------- |
| Running it yourself, on any repo (the usual case)               | Globally, as above           |
| Trying it, or running it now and then                           | Not at all: use `npx`        |
| In a Node repo where everyone, or CI, must run the same version | Pin it as a dev dependency   |

**With `npx`**, put `npx @nonameolsson/nightjar` wherever the docs say `nightjar`:

```bash
npx @nonameolsson/nightjar init
```

**As a dev dependency**, install it in the repo and run it as `npx nightjar`:

```bash
npm i -D @nonameolsson/nightjar
```

**From a clone** of Nightjar's own repo, pack it and install the file that `npm pack` names:

```bash
npm ci
npm pack
npm i -g ./nonameolsson-nightjar-*.tgz
```

## Update Nightjar

Update it the way you installed it:

| Your install | To update |
| --- | --- |
| Global | `npm i -g @nonameolsson/nightjar@latest` |
| `npx` | `npx @nonameolsson/nightjar@latest`, once |
| Dev dependency | `npm i -D @nonameolsson/nightjar@latest` in the repo, then commit the lockfile |
| From a clone | `git pull`, then pack and install it again |

Then restart what is running. A [`--watch`](reference/cli.md#nightjar-build) run or an open [`nightjar ui`](reference/cli.md#nightjar-ui) keeps the version it started with. Stopping a run loses nothing already built ([Stop and restart a run](run.md#stop-and-restart-a-run)).

Last, run [`nightjar doctor`](reference/cli.md#nightjar-doctor) in the repo. It says when [the Nightjar section in your agent file](init.md#update-the-section) is older than your install. What each release changed is in the [Changelog](../../CHANGELOG.md).

## Remove Nightjar

Stop any run first. To take Nightjar off your machine:

```bash
npm rm -g @nonameolsson/nightjar
```

Then delete what it kept, if you want nothing left:

- **`~/.nightjar/`** holds its worktrees and the clones it made of other repos. Copy out any [set-aside folder](factory-folder.md) you still need.
- **`~/.config/nightjar/`** holds [your own settings](settings.md) and the private key of a [Nightjar App](nightjar-app.md). Uninstall the App on GitHub too.

To take it out of a repo, delete these:

- `factory.json` and the `.factory/` folder, with its line in `.gitignore`. That folder is the only record of what your builds did and cost.
- The Nightjar section in your agent file, between [its two marker comments](init.md#the-agent-file).
- The dev dependency, with `npm rm @nonameolsson/nightjar`, if you pinned it.

Then run `git worktree prune`, so git forgets the worktrees you deleted. The Features, the drafts and the labels stay on your Tracker and Code host until you remove them there.

## In a Claude Code cloud session

A cloud session at claude.ai/code has no `bubblewrap` or `socat`, so Nightjar refuses to build there until you install them. Let the environment do it each time a session starts:

1. Open the cloud environment menu in the session's title bar, pick your environment, then **Edit**.
2. Put this in **Setup script**:

   ```bash
   apt-get update -qq && apt-get install -y -qq bubblewrap socat
   ```

3. Start a new session. The one that is open does not get the change.

[`nightjar doctor`](reference/cli.md#nightjar-doctor) then passes its `sandbox` line.

To work on Nightjar itself, run this repo's [`scripts/cloud-setup.sh`](../../scripts/cloud-setup.sh) instead. It also installs Node 24, the checkout's dependencies and the `laws-of-ux` plugin for Claude Code:

```bash
if [ -d nightjar ]; then bash nightjar/scripts/cloud-setup.sh; fi
```

Next: [Your first Feature](first-feature.md). Stuck? See [Troubleshooting](troubleshooting.md).
