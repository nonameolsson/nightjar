# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## What this is

Nightjar builds a repo's Features with nobody at the keyboard: it reads Tickets from a Tracker, has a Coding agent build each one, and opens one draft pull request per Feature on a Code host. Specced in #1, with its tickets as that issue's sub-issues.

Words: `GLOSSARY.md`. Use its terms exactly. Decisions: `docs/adr/`. Judgement calls the reviewer holds the code to: `CODING_STANDARDS.md`. UI colors and design principles: `DESIGN.md` (product context: `PRODUCT.md`). The user's docs: the Articles in `docs/articles/`, the one place each command, flag, key and Signal is written; `docs/articles/README.md` is their index, and `npm run site` builds them into the docs site. The README is a pitch (platforms, install, a link to the site), not the reference.

## Build, lint, test

Node 24, TypeScript, npm. `mise.toml` pins Node 24 (`mise trust`, then `mise install`). In a Claude Code cloud session, `scripts/cloud-setup.sh` installs the sandbox's `bubblewrap` and `socat`, Node 24 and the dependencies; an environment's setup script runs it (`docs/articles/install.md`, "In a Claude Code cloud session").

- `npm run check`: what CI runs (its steps are in `package.json`). About 5 minutes in a cloud container, past Bash's 120s timeout: run it in the background as `npm run check > <file> 2>&1`, with nothing after it, so the task's exit code is the check's. It reads the working tree as it runs: to keep editing meanwhile, check a `git worktree` of `HEAD` (symlink `node_modules`, as below). Run it before a commit (in a Nightjar Session, see the last bullet).
- `npm test`: every spec (Vitest). One file: `npx vitest run src/build.spec.ts`; one test: `npx vitest run src/build.spec.ts -t 'hands back a Ticket'`.
- `npm run build`: compiles `src/` to `dist/`, and the page's browser scripts in `src/browser/` to `dist/browser/`; `dist/cli.js` is the `nightjar` bin.
- `npm run lint`, `npm run format`, `npm run typecheck`, `npm run quick` (typecheck, then lint). Lint one file: `npx eslint src/ui.spec.ts`.
- CI runs `npm run check` on every pull request (`.github/workflows/check.yml`); a hook in `.claude/settings.json` formats each file you change with Edit or Write; a pre-commit hook (`.husky/`) refuses a staged file prettier or eslint rejects: fix it with `npx --no-install prettier --write <file>`.
- `npm run site`: builds the docs site into the gitignored `site-dist/` from the Articles `docs/articles/README.md` lists (`scripts/site/`, ADR 0041), linking each term `docs/articles/words.md` defines to its definition the first time a section uses it (ADR 0053), keeping the `site-dist/pictures/` that `npm run pictures` shot. It fails, with the file and line, on Markdown the reader does not read (raw HTML among it) and on a link to a file or heading that does not exist; `scripts/site/build.spec.ts` builds the real Articles, so `npm test` catches the same.
- `npm run site:test`: serves the built `site-dist/` under `/nightjar/`, as GitHub Pages does (`scripts/site/serve.ts`), and drives it in Playwright's Chromium (`scripts/site/site-test.ts`): the sidebar, ⌘K search, a term's popover (ADR 0053), the heading links, the Contents button at 390px, the 404 page, the text with JavaScript off, no request off the local origin, and WCAG AA contrast in light and dark (`scripts/site/contrast.ts`). Run it after `npm run pictures -- --out site-dist/pictures` and `npm run site`.
- The browser ones, `npm run pictures` and `npm run site:test`, need a browser (`npx playwright install chromium`), so only CI runs them: the `site` job of `.github/workflows/check.yml` on each pull request, and `.github/workflows/site.yml`, which deploys `site-dist/` to GitHub Pages on each push to `main`. `npm run check` needs no browser; the specs cover their pure parts.
- `npm run pictures -- --out DIR`: shoots the `nightjar ui` pictures the Articles show, each in light and dark, with Playwright from the `ui:dev` scenarios (`scripts/site/pictures.ts`; its `PICTURES` list, in `src/handbook/pictures.ts`, names each one's scenario, route and viewport). It needs a browser (`npx playwright install chromium`), so only CI runs it; `npm run check` does not. An Article shows one as `![alt](https://nonameolsson.github.io/nightjar/pictures/<name>.png)`: the reader fails a name the list lacks, and the site build makes it a `<picture>` with the `-dark` file for a dark scheme.
- `npm run schema`: rewrites `schema/factory.schema.json` from the zod schema in `src/config.ts`. A spec fails while the two differ.
- `npm run reference`: rewrites the three Articles in `docs/articles/reference/` (`factory.json` keys, CLI commands, Signals) from the code (`scripts/site/reference.ts`). A spec fails while they differ; a new `*_USAGE` constant must be added to its `COMMANDS` list. A branch that changes them owes an Article (`npm run docs:check`, under "Keeping docs current"). They mark each key, command, Signal and view that `docs/articles/reference/released.json` (the latest release's surface) lacks as Unreleased; only the release workflow rewrites that file, with `npm run reference -- --released`.
- `npm run ui:dev [building|two-builds|review-round|conflict-fix|review-handed|fleet|many-repos|sweep|github-sweep|idle|paused|stopped|off|shelf|preflight-stopped|long-session|measures|causes|blocked|survey]`: the `nightjar ui` page over mock `.factory/` files and stand-ins for the Tracker and the Code host (open drafts and merged pull requests), restarting on each edit (`PORT` picks the port; `-- idle` picks the scenario; `NIGHTJAR_UI_NOW`, an ISO time, holds its clock at that instant). The mock files sit in one folder per scenario under the OS temp dir, which it prints: each start writes them again, and a file you add under its `.factory/logs/` stays. `github-sweep` is the Fleet's Sweep grid on GitHub with `tracker.reach` "owner": one Sweep over six repos of the owner `acme`, read through the real GitHub adapters over a fake GitHub (`src/github/fake-owner-sweep.ts`). `measures` adds six months of past Features, their drafts and merges, for the Measures tab. `causes` fills Today's Your move with one Feature for each Cause (a Status note names the Cause of those handed back; the pull requests and the Stranded Feature are made from the Code host stand-in and the Logbook). `blocked` has Shelf Feature #530 whose Ticket waits on a Ticket of Feature #471, which has an open draft: `-- blocked --get '/feature?id=530'` prints the drawer's panel with the Blocking Feature's line. It also holds one card of each kind that says "Waits on Feature #N": #540 in the Queue, #550 in Waiting on you (it waits on #471 and on Bob's #480, which is on no page, so its id links to the Tracker) and #560 in Pull request, a partial draft. `survey` writes a Survey of an invoicing app with five candidates for the Survey tab (`/#survey`). `long-session`'s two Sessions (`/sessions/dev`, running, and `/sessions/s-272-1`) are noisy stream-json, as Claude Code writes it, from `scripts/ui-dev-stream.ts`. To check a change, `-- building --get /features/264` prints that route's HTML once the mock Tracker is read, and exits. To look at it, `.claude/skills/impeccable/scripts/impeccable shot http://127.0.0.1:<PORT>/#today --viewport 1280x800`; the page scrolls inside `#scroll`, so a full-page capture holds one viewport, and every card has a hidden copy for the drawer, so a script selects within `[data-band]` or `.mat`.
- `npm run self -- <command>` (`-- --watch`, `-- doctor`): builds this checkout and runs it on this repo. Run Nightjar on Nightjar this way, not with a global or `npx` install: `factory.json` may already use a key that no release has yet, and a release refuses an unknown key. It runs whatever this checkout holds, not a release, so keep the checkout on an up-to-date `main` when you start it; a `--watch` run keeps the code it started with. Do not `npm link` it, which points every repo's global `nightjar` at this checkout.
- In a Nightjar Session, run only what `factory.json`'s `allowedCommands` lists, one command per call: the specs for the files you change as `npm test -- src/build.spec.ts`, and `npm run format` after your edits, as no hook runs. `npm run quick` is the quick check a fix round is asked to run: it runs typecheck and lint as one allowed command. `npx`, pipes, `;` and `&&` are refused. The sandbox refuses the ports `ui`, `intake`, `serve` and the CLI specs open (EPERM), so skip `npm run check`: Nightjar runs it outside the sandbox after you. Your branch can be behind main: before you ask a question or report blocked over a missing file, read main's copy with `git show origin/main:<path>` or `git ls-tree origin/main <dir>`.
- In a Claude Code cloud session the clone is shallow: run `git fetch --unshallow origin` before `git log -S` or `npm run docs:check`, which passes without a base. Run `npm ci` before `npx --no-install prettier`. For `npm run site:test`, launch Chromium with `executablePath: '/opt/pw-browsers/chromium'` while you run it, and don't commit that.
- When several pull requests fail the same CI job, check `main` first: a red `main` fails every branch cut from it.

## Architecture

The module map is `docs/architecture.md`. The rules that are not visible from the code:

- `src/build.ts`, the build loop, talks only to the `Tracker` and `CodeHost` interfaces and speaks of Signals.
- Only `src/github/` calls `gh` (a lint rule holds this); only `src/azure-devops/` calls Azure DevOps.
- Specs sit beside their code as `*.spec.ts` and run over `src/fakes/`. `src/cli.run.spec.ts` runs the real command end to end; `src/fakes/machine.ts` is a machine of stand-ins (git checkout, `gh`, `az`, `claude`, and `bwrap` and `socat` for the sandbox check, alone on the PATH; `machine(['bwrap'])` leaves one off), so a stand-in script may use shell builtins only. `cli.run.spec.ts`, and the `init` and `doctor` specs, share its one `claude`. A spec that runs `runNightjar` in this process passes a `FakeGitHub` as `Host.gh` (and a `FakeAzureDevOps` as `Host.request`); only `cli.run.spec.ts`, which runs a process, reaches the machine's `gh`.
- Sessions run in the sandbox (`src/settings.ts`): no network, no port. Nightjar's own `setup`, check and `serve` run outside it (`src/check.ts`, ADR 0005), so a check a Session runs can fail where Nightjar's passes.
- A Workflow only adds Steps to the loop: it can never loosen the deny rules in `src/settings.ts`.
- Specs use placeholder repo names (`o/app`); `scripts/leak-check.spec.ts` rejects a real one, even from a ticket mockup.
- A fresh worktree has no `node_modules`: run `npm install` before `npm run check`. For a quick merge or commit in a temporary worktree, `ln -s <main checkout>/node_modules node_modules` instead, so the pre-commit hook runs.

## Keeping docs current

A change that alters what a user or contributor sees (a command, a `factory.json` key, a Signal, a page of `nightjar ui`, a module's role) ships with its docs in the same pull request. Revise the page that describes it, or add a section when none does: the matching Article in `docs/articles/` (the user's docs, and the one place to write each thing: link to it rather than repeat it, and list a new Article in `docs/articles/README.md`), the README only for its platforms and install, `docs/architecture.md` for a module-map change, `docs/custom-adapters.md` or `docs/ticket-contract.md` for adapter and ticket changes, and `GLOSSARY.md` for a new term. A decision worth keeping gets an ADR. Write or revise an Article with the `documentation` skill: the reader's task first, short sentences, and edge cases in Reference or Troubleshooting rather than in a how-to. Before finishing, grep the docs for the old name or behaviour and update every hit.

`npm run docs:check` (`scripts/docs-check.ts`), the last step of `npm run check`, holds a branch to this. It diffs the working tree from the merge base of `HEAD` with `origin/main` (or with the branch `DOCS_BASE` names); a branch whose diff changes a reference Article in `docs/articles/reference/` (a key, a command, a flag, a Signal or a `nightjar ui` view changed, and `npm run reference` rewrote it) must also change another Article: a file in `docs/articles/` outside `reference/`, `docs/ticket-contract.md` or `docs/custom-adapters.md`. When no Article needs to change, a commit since the base says why in a trailer, `Docs: none, <why>`, with the reason after the comma. The fault names the reference files that changed and the headings added or removed in them. With no base to compare with (a shallow clone, or `main` itself) it says so and passes; CI's `check` job fetches full history for it.

## Agent skills

### Pull requests

Write the PR body with the `pr` skill.

### Skill updates

The skills in `.claude/skills/` change only through a reviewed pull request; Impeccable's update arrives weekly from `.github/workflows/update-impeccable.yml`. When a skill offers to update itself (Impeccable's `UPDATE_AVAILABLE`), tell the person the update comes as that pull request (or from running the workflow in the Actions tab), and go on with the task.

### Nightjar's drafts

Before you work on a pull request Nightjar opened, or give a Feature the Go, see `docs/agents/nightjar-drafts.md`.

### Issue tracker

GitHub Issues (`nonameolsson/nightjar`) via `gh api` (REST); `gh issue` and `gh pr` fail in a cloud session. Use `gh api` over the GitHub MCP tools, whose issue reads return every body in full. Before reading or writing an issue, see `docs/agents/issue-tracker.md`: it says how to tell whether a pull request already built it. When a person shows a `nightjar ui` page or asks why a Feature or one of its Sessions stopped, failed or went wrong, or asks you to rebase or fix its branch, see `docs/agents/diagnosing-a-build.md`.

### Model and effort

Before building tickets (`/implement-spec`, `/implement`), see `docs/agents/model-and-effort.md`: each ticket names the model and effort its implementer runs on.

### Milestones

Every issue you create goes in a milestone, stability first. See `docs/agents/milestones.md`.

### Triage labels

Default five labels (`needs-triage`, `needs-info`, `ready-for-agent`, `ready-for-human`, `wontfix`). See `docs/agents/triage-labels.md`.

### Domain docs

Single-context. Before reading or writing `GLOSSARY.md` or an ADR, and when a grilling settles, see `docs/agents/domain.md`.
