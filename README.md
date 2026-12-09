<h1 align="center">
  <img src="docs/design/banner.webp" alt="Nightjar: the software factory that works while you are sleeping">
</h1>

Nightjar builds a repo's Features with nobody at the keyboard. It reads a Feature's Tickets from a Tracker, has a Coding agent (Claude Code) build each one on a single branch, and opens one draft pull request per Feature on a Code host.

Today the Tracker is GitHub Issues or Azure DevOps Boards, and the Code host is GitHub or Azure Repos, chosen apart. The words used here (Feature, Ticket, Signal, Go, …) are defined in [GLOSSARY.md](GLOSSARY.md).

Write down what you want, in small Tickets anyone could check, give it the Go before you leave, and come back to a draft pull request to review. The Coding agent works in a sandbox with no network, on your own Claude plan and under a daily cap you set, and the merge stays yours.

## How it works

1. **You write a Feature**: an issue with a spec, split into small Tickets, each with acceptance criteria.
2. **You give it the Go**: assign the Feature to yourself and add the `factory-go` label.
3. **Nightjar builds it**: one Ticket at a time, on its own branch, running your repo's check after each one.
4. **You get a draft pull request**: one per Feature, with a commit per Ticket and a review already done.
5. **You review it**: merge it, or comment and give the Go again to have Nightjar answer.

To find what Nightjar built, filter your Tracker for the **Nightjar mark**: the `nightjar` label that goes on each Feature a build takes and on each draft pull request it opens, and stays on them. Filter your pull request list for it too. On Azure DevOps it is a tag on the work item and a label on the pull request. Rename it with the `mark` key of `factory.json` ([`mark`](docs/articles/configure.md#mark-the-nightjar-mark)). It is no Signal: Nightjar never reads it, so deleting it or adding it by hand changes nothing about a build. `nightjar init` creates its label on GitHub beside the Signal labels, with the description "Nightjar: built by Nightjar", and leaves a label of that name that exists as it is.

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

In the repo you want built:

```bash
npm i -g @nonameolsson/nightjar
nightjar init
```

## Docs

Everything else, from your first Feature to every command, `factory.json` key and Signal, is on the docs site: **<https://nonameolsson.github.io/nightjar/>**. The site is built from the Articles in [`docs/articles/`](docs/articles/README.md), which read on GitHub too. Start with [Install](docs/articles/install.md) and [Your first Feature](docs/articles/first-feature.md); what a Ticket must hold is [the Ticket contract](docs/ticket-contract.md).

## Develop

With [mise](https://mise.jdx.dev/), `mise.toml` pins Node 24: run `mise trust` and `mise install` once. Without mise, install Node 24 yourself.

```bash
npm ci
npm run check    # typecheck, lint, format check, every spec, the build, then the leak, pack and docs checks
npm run site     # the docs site from docs/articles/, into site-dist/
npm run pictures -- --out site-dist/pictures  # the nightjar ui pictures the Articles show (needs a Playwright browser)
npm run site:test  # drives the built site-dist/ in a browser (needs a Playwright browser)
npm run reference              # the reference Articles in docs/articles/reference/, from the code
npm run reference -- --released  # docs/articles/reference/released.json: the code's keys, commands, Signals and views
```

The reference Articles mark each item `released.json` lacks as Unreleased. Nobody writes `released.json` by hand: on each release the release workflow writes it from the release's tag and rewrites the reference Articles, in its `Release X.Y.Z` commit on `main` ([RELEASING.md](RELEASING.md)).

See [CLAUDE.md](CLAUDE.md) for the layout and [docs/adr/](docs/adr/) for the decisions.

## Licence

MIT, see [LICENSE](LICENSE).
