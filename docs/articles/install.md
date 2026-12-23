# Install

Get your machine ready and install Nightjar once. It takes a few minutes.

## What you need

- macOS, Linux or WSL2, with Node 24 and git.
- `gh` (GitHub) or `az` (Azure DevOps), signed in.
- `claude` (Claude Code), signed in.
- On Linux and WSL2, `bubblewrap` and `socat`.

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
