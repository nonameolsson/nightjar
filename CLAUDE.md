# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## What this is

Nightjar builds a repo's Features with nobody at the keyboard: it reads Tickets from a Tracker, has a Coding agent build each one, and opens one draft pull request per Feature on a Code host. Specced in #1, with its tickets as that issue's sub-issues.

Words: `GLOSSARY.md`. Use its terms exactly. Decisions: `docs/adr/`. Judgement calls the reviewer holds the code to: `CODING_STANDARDS.md`. UI colors and design principles: `DESIGN.md` (product context: `PRODUCT.md`). The user's docs: the Articles in `docs/articles/`, the one place each command, flag, key and Signal is written; `docs/articles/README.md` is their index, and `npm run site` builds them into the docs site. The README is a pitch (platforms, install, a link to the site), not the reference.

## Build, lint, test

Node 24, TypeScript, npm. `mise.toml` pins Node 24 (`mise trust`, then `mise install`). In a Claude Code cloud session, `scripts/cloud-setup.sh` installs the sandbox's `bubblewrap` and `socat`, Node 24, the dependencies and the `laws-of-ux` plugin; an environment's setup script runs it (`docs/articles/install.md`, "In a Claude Code cloud session").

- `npm run check`: what CI runs (its steps are in `package.json`). About 5 minutes in a cloud container, past Bash's 120s timeout: run it in the background as `npm run check > <file> 2>&1`, with nothing after it, so the task's exit code is the check's. It reads the working tree as it runs: to keep editing meanwhile, check a `git worktree` of `HEAD` (symlink `node_modules`, as below). Run it before a commit (in a Nightjar Session, see the last bullet).
- `npm test`: every spec (Vitest). One file: `npx vitest run src/build.spec.ts`; one test: `npx vitest run src/build.spec.ts -t 'hands back a Ticket'`.
- `npm run properties`: hunts with the property tests (`src/*.properties.spec.ts`, fast-check), new inputs each time; `npm test` runs them with fixed ones. Before you write one, see "Property tests" in `docs/agents/dev-loop.md`.
- `npm run build`: compiles `src/` to `dist/`, and the page's browser scripts in `src/browser/` to `dist/browser/`; `dist/cli.js` is the `nightjar` bin.
- `npm run lint`, `npm run format`, `npm run typecheck`, `npm run quick` (typecheck, then lint, then `specs:check` and `design:check`, then the docs specs `scripts/docs-links.spec.ts`, `scripts/long-sentences.spec.ts`, `scripts/long-blocks.spec.ts` and `scripts/site/build.spec.ts`). Lint one file: `npx eslint src/ui.spec.ts`.
- `npm run quick:fix`: `npm run format`, then `npm run quick`. It is this repo's `quickCheck`, the quick check Nightjar runs after each Session, so it rewrites files and Nightjar commits what it rewrote. `npm run quick` and `npm run check` rewrite nothing, so CI still fails on an unformatted file.
- CI runs `npm run check` on every pull request (`.github/workflows/check.yml`); a hook in `.claude/settings.json` formats each file you change with Edit or Write; a pre-commit hook (`.husky/`) refuses a staged file prettier or eslint rejects: fix it with `npx --no-install prettier --write <file>`.
- The docs site (`npm run site`, `npm run site:test`, `npm run pictures`): see `docs/agents/dev-loop.md` before you change an Article's links, the site's scripts or a picture.
- `npm run ui:dev [scenario]`: the `nightjar ui` page over mock files. Before you change or check the page, see `docs/agents/dev-loop.md` for the scenarios and how to look at a route.
- In a Claude Code cloud session (a shallow clone, no `node_modules`, no Playwright browser of the pinned version), see `docs/agents/dev-loop.md` before `git log -S`, `docs:check`, `npx prettier` or `site:test`.
- `npm run schema`: rewrites `schema/factory.schema.json` from the zod schema in `src/config.ts`. A spec fails while the two differ.
- `npm run reference`: rewrites the Articles in `docs/articles/reference/` (`factory.json` keys, CLI commands, Signals, and a page per entry point of the package, from each export's doc comment) from the code (`scripts/site/reference.ts`). A spec fails while they differ; a new `*_USAGE` constant must be added to its `COMMANDS` list, and a new export needs a doc comment above its declaration. A branch that changes them owes an Article (`npm run docs:check`, under "Keeping docs current"). They mark each key, command, Signal, view and export that `docs/articles/reference/released.json` (the latest release's surface) lacks as Unreleased; only the release workflow rewrites that file, with `npm run reference -- --released`.
- `npm run self -- <command>` (`-- --watch`, `-- doctor`): builds this checkout and runs it on this repo. Run Nightjar on Nightjar this way, not with a global or `npx` install: `factory.json` may already use a key that no release has yet, and a release refuses an unknown key. It runs whatever this checkout holds, not a release, so keep the checkout on an up-to-date `main` when you start it; a `--watch` run keeps the code it started with. Do not `npm link` it, which points every repo's global `nightjar` at this checkout.
- In a Nightjar Session, run only what `factory.json`'s `allowedCommands` lists, one command per call: the specs for the files you change as `npm test -- src/build.spec.ts`, and `npm run format` after your edits, as no hook runs. After adding an Article or a heading, run `npm run pages`. `npm run quick:fix` is the quick check a fix round is asked to run: it formats, then runs typecheck, lint, `specs:check`, `design:check` and the docs specs as one allowed command, so run it before you finish when you changed a module in `src/` or the stylesheet. An Article has no spec beside it, so a Session that changes one (in `docs/articles/`, `docs/ticket-contract.md` or `docs/custom-adapters.md`) runs `npm run quick:fix` before it finishes: it fails on a heading `docs/pages.json` lacks (run `npm run pages` when the fault names `docs/pages.json`), on a page with more sentences over 35 words than `docs/long-sentences.json` counts for it, or more long paragraphs and list items than `docs/long-blocks.json` counts (split the ones you added; never raise a count) and on a mention of a command, flag, key, Signal or view that does not link to its Reference entry (link it as the fault writes it). `npx`, pipes, `;`, `&&` and output written to a file (`> file`) are refused. The sandbox refuses the ports `ui`, `intake`, `serve` and the CLI specs open (EPERM), so skip `npm run check`: Nightjar runs it outside the sandbox after you. Your branch can be behind main: before you ask a question or report blocked over a missing file, read main's copy with `git show origin/main:<path>` or `git ls-tree origin/main <dir>`.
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

A change that alters what a user or contributor sees (a command, a `factory.json` key, a Signal, a page of `nightjar ui`, a module's role) ships with its docs in the same pull request. Revise the page that describes it, or add a section when none does: the matching Article in `docs/articles/` (the user's docs, and the one place to write each thing: link to it rather than repeat it, list a new Article in `docs/articles/README.md`, run `npm run pages` after adding an Article or a heading, and give a removed or renamed Article or heading an entry in `docs/redirects.json`), the README only for its platforms and install, `docs/architecture.md` for a module-map change, `docs/custom-adapters.md` or `docs/ticket-contract.md` for adapter and ticket changes, and `GLOSSARY.md` for a new term. A Feature that changes what a person can do or see adds a Changelog entry as a file of its own, `changelog/<n>.md`, never to `CHANGELOG.md`, which only a release writes: see `docs/agents/changelog.md` for when one is due, its form, and the `Changelog: none, <why>` excuse. A decision worth keeping gets an ADR. Write or revise an Article with the `documentation` skill: the reader's task first, short sentences, and edge cases in Reference or Troubleshooting rather than in a how-to. Before finishing, grep the docs for the old name or behaviour and update every hit.

`npm run docs:check` (`scripts/docs-check.ts`), near the end of `npm run check`, holds a branch to this. It diffs the working tree from the merge base of `HEAD` with `origin/main` (or with the branch `DOCS_BASE` names); a branch whose diff changes a reference Article in `docs/articles/reference/` (a key, a command, a flag, a Signal or a `nightjar ui` view changed, and `npm run reference` rewrote it) must also change another Article: a file in `docs/articles/` outside `reference/`, `docs/ticket-contract.md` or `docs/custom-adapters.md`. When no Article needs to change, a commit since the base says why in a trailer, `Docs: none, <why>`, with the reason after the comma. The fault names the reference files that changed and the headings added or removed in them. With no base to compare with (a shallow clone, or `main` itself) it says so and passes; CI's `check` job fetches full history for it.

`npm run changelog:check` (`scripts/changelog-check.ts`), run just before `docs:check`, holds a branch to the Changelog, on the same base (`DOCS_BASE` names it too; the base logic is `scripts/branch-base.ts`). A branch whose diff changes an Article (a file in `docs/articles/`, `docs/ticket-contract.md` or `docs/custom-adapters.md`, the reference included) must also add or change an entry file in `changelog/`, or change `CHANGELOG.md` (as when it rewords an Unreleased entry there), unless a line of a commit message since the base reads `Changelog: none, <why>`, with the reason after the comma. It also fails a branch that adds an entry to `CHANGELOG.md`, that adds or changes an entry with a `Version:` line, or changes or removes an entry that had one at the base: only the release workflow stamps, and a shipped entry is never edited. The check Nightjar runs on a Ticket's work, and on a Step after all Tickets that comes before the `changelog` Step, sets `NIGHTJAR_TICKET_CHECK=1`, which waits the missing-entry fault for the `changelog` Step after all Tickets and keeps the other faults. See `docs/agents/changelog.md`.

A change to how a build works, or to which module does what, also updates the site's page of how Nightjar works inside, `website/inside/index.html`: its stations, its stories and its technical map. `npm run inside:check` (`scripts/inside-check.ts`), the last step of `npm run check`, holds a branch to this, on the same base. A branch that changes `docs/articles/learn/one-build.md`, or a section of `docs/architecture.md` the page draws (`MAP_SECTIONS` in the script), must also change the page. When the page still holds, a line of a commit message since the base says why: `Inside: none, <why>`, with the reason after the comma. A Nightjar Session puts that line in its summary, which Nightjar commits; on a Ticket's work (`NIGHTJAR_TICKET_CHECK=1`) the check only says the fault, and the later checks and CI hold it. A change to the front page's colors or menu (`website/style.css`, `website/index.html`) is made in `website/inside/` too, which has its own copy.

## Agent skills

### Pull requests

Write the PR body with the `pr` skill.

### Skill updates

The skills in `.claude/skills/` change only through a reviewed pull request; Impeccable's update arrives weekly from `.github/workflows/update-impeccable.yml`. When a skill offers to update itself (Impeccable's `UPDATE_AVAILABLE`), tell the person the update comes as that pull request (or from running the workflow in the Actions tab), and go on with the task.

### UI work

Before you write or change the `nightjar ui` page (`src/ui*.ts`, `src/browser/`, `src/styles/`), read the `laws-of-ux` skill (from the `laws-of-ux` plugin, which `.claude/settings.json` installs from `nonameolsson/laws-of-ux`) and build in its Apply mode, alongside `DESIGN.md`. When a person asks to check a page against the Laws of UX, law by law, use its Audit mode; Impeccable stays the skill for design critique and polish. To audit a page of `nightjar ui`, run it with `npm run ui:dev` as `docs/agents/dev-loop.md` says.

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
