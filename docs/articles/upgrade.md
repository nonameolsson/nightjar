# Upgrade Nightjar

Install the new release, then bring what an older one copied into your repo up to date.

## Update your install

Update it the way you installed it:

| Your install | To update |
| --- | --- |
| Global | `npm i -g @nonameolsson/nightjar@latest` |
| `npx` | `npx @nonameolsson/nightjar@latest`, once |
| Dev dependency | `npm i -D @nonameolsson/nightjar@latest` in the repo, then commit the lockfile |
| From a clone | `git pull`, then pack and install it [again](install.md) |

Then restart what is running. A [`--watch`](reference/cli.md#nightjar-build) run or an open [`nightjar ui`](reference/cli.md#nightjar-ui) keeps the version it started with. Stopping a run loses nothing already built ([Stop and restart a run](run.md#stop-and-restart-a-run)).

## Upgrade your repo

A new install leaves your repo's copies as they were. These are [the Nightjar section in your agent file](init.md#the-agent-file) and [the Nightjar skills](write-a-feature.md#the-nightjar-skills) in `.claude/skills`. Do this in each repo that has them:

1. See what would change, with nothing written:

   ```bash
   nightjar upgrade --dry-run
   ```

2. Make the change:

   ```bash
   nightjar upgrade
   ```

3. Read the changes with `git diff`, then commit them.

[`nightjar upgrade`](reference/cli.md#nightjar-upgrade) shows each change before it writes. It asks nothing:

```text
nightjar: updating .claude/skills/nightjar-setup/SKILL.md, untouched since release 0.11.0 wrote it, as follows:
  …
  - an old line
  + a new line
  …
nightjar: updated .claude/skills/nightjar-setup/SKILL.md to release 0.12.0
```

To check later whether a repo is behind, run [`nightjar doctor`](reference/cli.md#nightjar-doctor). It warns for the agent file and for each skill that an older release wrote.

## What it leaves alone

[`nightjar upgrade`](reference/cli.md#nightjar-upgrade) rewrites only a copy it can tell you never edited.

| The copy | What happens |
| --- | --- |
| Untouched, from an older release | Rewritten |
| Edited by you | Left, with a line on how to update it by hand |
| From an early release, which recorded nothing about it | Left, with the same line |
| From a newer release than yours | Left |

It adds nothing: a skill or a section your repo lacks stays missing. It does not change `factory.json`, so a Workflow you copied into it stays as you wrote it.

## Update an edited copy by hand

For the agent file, see [The Nightjar section in your agent file is out of date](troubleshooting.md#the-nightjar-section-in-your-agent-file-is-out-of-date).

For a skill, such as `nightjar-setup`:

1. Move `.claude/skills/nightjar-setup` out of `.claude/skills`.
2. Run [`nightjar init --skills`](reference/cli.md#nightjar-init). It copies the current skill.
3. Put your changes into the new copy, then delete the old folder.

What each release changed is in the [Changelog](../../CHANGELOG.md).
